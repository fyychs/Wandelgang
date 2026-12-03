import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const LINE_LIMIT = 400;

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'locales' || entry.name === 'data' || entry.name === 'node_modules') continue;
      out.push(...collectSourceFiles(full));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      if (entry.name.endsWith('.d.ts')) continue;
      out.push(full);
    }
  }
  return out;
}

/** Counts non-blank, non-comment-only lines of code (matching shared rule S29 and its file-size check). */
function countCodeLines(content: string): number {
  let count = 0;
  let inBlockComment = false;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    if (inBlockComment) {
      if (line.includes('*/')) inBlockComment = false;
      continue;
    }
    if (line.startsWith('//')) continue;
    if (line.startsWith('/*')) {
      if (!line.includes('*/')) inBlockComment = true;
      continue;
    }
    count += 1;
  }
  return count;
}

describe('file-size ceiling (S29)', () => {
  it('keeps every product source file at or below 400 lines of code', () => {
    const roots = [
      path.join(REPO_ROOT, 'packages/shared/src'),
      path.join(REPO_ROOT, 'packages/server/src'),
      path.join(REPO_ROOT, 'packages/web/src'),
    ];
    const files = roots.flatMap(collectSourceFiles);
    expect(files.length).toBeGreaterThan(20);

    const violations: string[] = [];
    for (const file of files) {
      const loc = countCodeLines(fs.readFileSync(file, 'utf8'));
      if (loc > LINE_LIMIT) {
        violations.push(`${path.relative(REPO_ROOT, file)}: ${loc} LOC (limit ${LINE_LIMIT})`);
      }
    }
    expect(violations).toEqual([]);
  });
});
