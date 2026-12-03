import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'locales' || entry.name === 'data' || entry.name === 'sw' || entry.name === 'node_modules') continue;
      results.push(...collectTsFiles(full));
    } else if ((entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) && !entry.name.endsWith('.d.ts')) {
      results.push(full);
    }
  }
  return results;
}

function extractImports(content: string): string[] {
  const imports: string[] = [];
  for (const match of content.matchAll(/(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g)) {
    if (match[1]) imports.push(match[1]);
  }
  return imports;
}

function resolveRelative(fromFile: string, specifier: string): string | null {
  if (!specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')];
  return candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile()) ?? null;
}

describe('architecture boundaries and import cycles (S36)', () => {
  it('has zero circular dependencies across packages/shared, packages/server, and packages/web', () => {
    const roots = [
      path.join(REPO_ROOT, 'packages/shared/src'),
      path.join(REPO_ROOT, 'packages/server/src'),
      path.join(REPO_ROOT, 'packages/web/src'),
    ];
    const files = roots.flatMap(collectTsFiles);
    const graph = new Map<string, string[]>();

    for (const file of files) {
      const specs = extractImports(fs.readFileSync(file, 'utf8'));
      const edges = specs.map((s) => resolveRelative(file, s)).filter((resolved): resolved is string => resolved !== null);
      graph.set(file, edges);
    }

    const visited = new Set<string>();
    const stack = new Set<string>();
    const cycles: string[] = [];

    function dfs(node: string, trail: string[]): void {
      if (stack.has(node)) {
        const startIdx = trail.indexOf(node);
        cycles.push(
          trail
            .slice(startIdx)
            .map((p) => path.relative(REPO_ROOT, p))
            .join(' -> ')
        );
        return;
      }
      if (visited.has(node)) return;
      visited.add(node);
      stack.add(node);
      for (const next of graph.get(node) ?? []) {
        dfs(next, [...trail, next]);
      }
      stack.delete(node);
    }

    for (const file of files) {
      dfs(file, [file]);
    }

    expect(cycles).toEqual([]);
  });

  it('enforces inward dependency direction: shared has zero framework or Node I/O imports, and web/server stay decoupled', () => {
    const sharedFiles = collectTsFiles(path.join(REPO_ROOT, 'packages/shared/src'));
    const forbiddenInShared = /^(?:node:|react|express|better-sqlite3|zustand|lucide-react|@lingui)/;
    const sharedViolations: string[] = [];

    for (const file of sharedFiles) {
      for (const spec of extractImports(fs.readFileSync(file, 'utf8'))) {
        if (forbiddenInShared.test(spec) || spec.includes('/server/') || spec.includes('/web/')) {
          sharedViolations.push(`${path.relative(REPO_ROOT, file)} imports ${spec}`);
        }
      }
    }

    const webFiles = collectTsFiles(path.join(REPO_ROOT, 'packages/web/src'));
    const crossViolations: string[] = [];
    for (const file of webFiles) {
      for (const spec of extractImports(fs.readFileSync(file, 'utf8'))) {
        if (spec.includes('packages/server') || spec.startsWith('node:') || spec === 'better-sqlite3' || spec === 'express') {
          crossViolations.push(`${path.relative(REPO_ROOT, file)} imports ${spec}`);
        }
      }
    }

    expect(sharedViolations).toEqual([]);
    expect(crossViolations).toEqual([]);
  });
});
