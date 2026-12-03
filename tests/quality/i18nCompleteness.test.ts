import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const EN_PO = path.join(REPO_ROOT, 'packages/web/src/locales/en/messages.po');
const DE_PO = path.join(REPO_ROOT, 'packages/web/src/locales/de/messages.po');

function parsePoEntries(filePath: string): Map<string, string> {
  const raw = fs.readFileSync(filePath, 'utf8');
  const entries = new Map<string, string>();
  const blocks = raw.split(/\n\n+/);

  for (let i = 1; i < blocks.length; i += 1) {
    const block = blocks[i] ?? '';
    const idMatch = /^msgid\s+"(.*)"$/m.exec(block);
    const strMatch = /^msgstr\s+"(.*)"$/m.exec(block);
    if (idMatch?.[1] && strMatch) {
      entries.set(idMatch[1].replace(/\\"/g, '"'), (strMatch[1] ?? '').replace(/\\"/g, '"'));
    }
  }
  return entries;
}

function extractPlaceholders(text: string): string[] {
  const names = new Set<string>();
  for (const match of text.matchAll(/\{([a-zA-Z0-9_]+)(?:,|\})/g)) {
    if (match[1]) names.add(match[1]);
  }
  return [...names].sort();
}

describe('i18n completeness and glossary consistency (S14, S17, S18)', () => {
  it('translates every English key in German with matching placeholders and calm factual copy', () => {
    const en = parsePoEntries(EN_PO);
    const de = parsePoEntries(DE_PO);

    expect(en.size).toBeGreaterThan(100);

    const missing: string[] = [];
    const placeholderMismatches: string[] = [];
    const exclamations: string[] = [];

    for (const [key] of en) {
      const translation = de.get(key);
      if (!translation || translation.trim().length === 0) {
        missing.push(key);
        continue;
      }
      const expectedVars = extractPlaceholders(key);
      const actualVars = extractPlaceholders(translation);
      if (expectedVars.join(',') !== actualVars.join(',')) {
        placeholderMismatches.push(`${key} -> ${translation}`);
      }
      if (key.includes('!') || translation.includes('!')) {
        exclamations.push(`${key} -> ${translation}`);
      }
    }

    expect(missing).toEqual([]);
    expect(placeholderMismatches).toEqual([]);
    expect(exclamations).toEqual([]);

    // Fixed glossary assertions (docs/GLOSSARY_DE.md)
    expect(de.get('Pure black')).toBe('Reines Schwarz');
    expect(de.get('Settings')).toBe('Einstellungen');
    expect(de.get('Roomfinder')).toBe('Raumfinder');
    expect(de.get('Semester dates')).toBe('Semestertermine');
    expect(de.get('Lecture period')).toBe('Vorlesungszeit');
    expect(de.get('Semester break')).toBe('Vorlesungsfreie Zeit');
  });
});
