/**
 * The name test (the rename of 2026-12-02): no file of the repository names Wandelgang's former name or
 * the app it replaces outside the explicit allowlist in scripts/old-names.mjs, and every allowlist entry is still
 * needed. The examples are built from parts, so this file itself holds no old name.
 */
import path from 'node:path';
import { describe, expect, it } from 'vitest';

interface Hit {
  where: string;
  file: string;
  name: string;
  match: string;
  reason: string | null;
}
interface Allowance {
  reason: string;
  paths: string[];
  line?: RegExp;
}
type Files = { file: string; text: string }[];

// A plain module path keeps TypeScript from asking for declarations of the .mjs script; the shape is asserted here
const scriptPath = '../../scripts/old-names.mjs';
const oldNames = (await import(scriptPath)) as {
  findOldNames: (files: Files, allowed?: Allowance[]) => Hit[];
  unusedAllowances: (hits: Hit[], allowed?: Allowance[]) => string[];
  forbiddenOldNames: (files: Files) => string[];
  repoFiles: (root: string) => Files;
};

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const former = 'Student' + 'es';
const replaced = ['LMU', 'Students'].join(' ');
const developers = ['lmu', 'devs'].join('-');

describe('old names in the repository', () => {
  const hits = oldNames.findOldNames(oldNames.repoFiles(REPO_ROOT));

  it('stand only where the allowlist allows them', () => {
    expect(hits.filter((hit) => hit.reason === null).map((hit) => `${hit.where} ${hit.match}`)).toEqual([]);
  });

  it('need every allowlist entry', () => {
    expect(oldNames.unusedAllowances(hits)).toEqual([]);
  });
});

describe('old-name check', () => {
  const allowed: Allowance[] = [{ reason: 'disclaimer', paths: ['ok.ts'], line: /not affiliated/ }];

  it('finds every spelling in text and in paths', () => {
    const files = [
      {
        file: 'docs/a.md',
        text: [`LMU ${former}`, `lmu-${former.toLowerCase()}`, `LMU_${former}`, replaced, `lmu_${'students'}`, developers].join('\n'),
      },
      { file: `data/${former.toLowerCase()}.db`, text: '' },
    ];
    expect(oldNames.findOldNames(files, allowed).map((hit) => `${hit.where} ${hit.name}`)).toEqual([
      'docs/a.md:1 former project name',
      'docs/a.md:2 former project name',
      'docs/a.md:3 former project name',
      'docs/a.md:4 replaced app',
      'docs/a.md:5 replaced app',
      "docs/a.md:6 replaced app's developers",
      'data/' + former.toLowerCase() + '.db (path) former project name',
    ]);
  });

  it('lets the students of LMU and allowed lines pass, and reports unused allowances', () => {
    const files = [
      { file: 'clubs.json', text: 'Orchestra of LMU students' },
      { file: 'ok.ts', text: `Wandelgang is not affiliated with ${replaced}.` },
      { file: 'bad.ts', text: `Welcome to ${replaced}` },
    ];
    const found = oldNames.findOldNames(files, allowed);
    expect(found.map((hit) => [hit.where, hit.reason])).toEqual([
      ['ok.ts:1', 'disclaimer'],
      ['bad.ts:1', null],
    ]);
    expect(oldNames.unusedAllowances(found, allowed)).toEqual([]);
    expect(oldNames.unusedAllowances([], allowed)).toEqual(['ok.ts: disclaimer']);
  });

  it('words what the snapshot refuses', () => {
    expect(oldNames.forbiddenOldNames([{ file: 'x.md', text: `see ${developers}` }])).toEqual([
      `x.md:1 names the replaced app's developers ("${developers}")`,
    ]);
  });
});
