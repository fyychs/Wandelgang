/**
 * The public mirror's leak check (scripts/public-snapshot.mjs, shared rule S44): private names from the names file
 * and absolute home paths are found per line, while ordinary text passes; private files and documents nobody named
 * public are refused, and every private path stays out of `git archive`. The examples use made-up names, since this
 * test is published too.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

type Leaks = (files: { file: string; text: string }[], patterns: RegExp[]) => string[];
type Patterns = (text: string) => RegExp[];
type PathProblems = (paths: string[]) => string[];
type OwnerReferences = (files: { file: string; text: string }[]) => string[];

// A plain module path keeps TypeScript from asking for declarations of the .mjs script; the shape is asserted here
const scriptPath = '../../scripts/public-snapshot.mjs';
const snapshot = (await import(scriptPath)) as {
  findLeaks: Leaks;
  readNamePatterns: Patterns;
  privatePathProblems: PathProblems;
  findOwnerReferences: OwnerReferences;
  PRIVATE_PATHS: string[];
};
const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const git = (...args: string[]) => execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' }).trim().split('\n');

// Built from parts so this file itself holds no absolute home path
const homePath = ['', 'home', 'someone', 'notes'].join('/');

describe('public snapshot leak check', () => {
  const quotedSafe = String.raw`(?<!['"])\bdevbox\b(?!['"])`;
  const patterns = snapshot.readNamePatterns(['# a comment', '', quotedSafe, 'example-host'].join('\n'));

  it('reads one pattern per line and skips comments and blank lines', () => {
    expect(patterns.map((pattern) => pattern.source)).toEqual([quotedSafe, 'example-host']);
  });

  it('finds private names and absolute home paths with file and line', () => {
    const leaks = snapshot.findLeaks(
      [
        { file: 'docs/a.md', text: ['fine', 'ssh devbox to deploy', `see ${homePath}`].join('\n') },
        { file: 'b.ts', text: "const host = 'example-host.local';" },
      ],
      patterns
    );
    expect(leaks).toEqual([`docs/a.md:2 names ${quotedSafe}`, 'docs/a.md:3 holds an absolute home path', 'b.ts:1 names example-host']);
  });

  it('lets a quoted code value with the same word and ordinary relative paths pass', () => {
    const files = [{ file: 'labels.ts', text: ["kind: 'devbox',", 'features/home/HomeView.tsx'].join('\n') }];
    expect(snapshot.findLeaks(files, patterns)).toEqual([]);
  });

  // The copyright holder is named once, at the end of LICENSE, in every project, and nowhere else; a notice above the
  // license text keeps GitHub from detecting the license
  it('lets the copyright line at the end of LICENSE name the holder, and nothing else', () => {
    const holder = snapshot.readNamePatterns('Mustermann');
    const terms = ['GNU AFFERO GENERAL PUBLIC LICENSE', 'END OF TERMS AND CONDITIONS'];
    const license = [...terms, '', 'Wandelgang', 'Copyright (C) 2026 Erika Mustermann', ''];
    expect(snapshot.findLeaks([{ file: 'LICENSE', text: license.join('\n') }], holder)).toEqual([]);
    expect(snapshot.findLeaks([{ file: 'LICENSE', text: license.slice(0, -1).join('\n') }], holder)).toEqual([]);

    const leaks = snapshot.findLeaks(
      [
        { file: 'README.md', text: 'Copyright (C) 2026 Erika Mustermann' },
        { file: 'LICENSE', text: ['Wandelgang', 'Copyright (C) 2026 Erika Mustermann', '', ...terms].join('\n') },
        { file: 'LICENSE', text: [...license.slice(0, -1), 'Erika Mustermann wrote this'].join('\n') },
        { file: 'docs/LICENSE', text: [...terms, 'Copyright (C) 2026 Erika Mustermann'].join('\n') },
        { file: 'LICENSE', text: [...terms, 'Copyright (C) 2026 Erika Mustermann <erika@example.org>'].join('\n') },
      ],
      holder
    );
    expect(leaks).toEqual([
      'README.md:1 names Mustermann',
      'LICENSE:2 names Mustermann',
      'LICENSE:5 names Mustermann',
      'LICENSE:6 names Mustermann',
      'docs/LICENSE:3 names Mustermann',
      'LICENSE:3 names Mustermann',
    ]);
  });
});

describe('public snapshot owner references', () => {
  // Built from parts, so this published test does not refer to anyone itself
  const role = ['main', 'tainer'].join('');
  const owner = (file: string) => `${file} refers to the project's owner in the third person`;

  it("refuses a project file that refers to the project's owner by role, and leaves third-party files alone", () => {
    const found = snapshot.findOwnerReferences([
      { file: 'docs/a.md', text: ['fine', `the ${role}'s shared rule`].join('\n') },
      { file: 'README.md', text: `${role.toUpperCase()}-authorized colors; ask the ${role}s` },
      { file: 'src/a.ts', text: 'an unmaintained helper, maintained elsewhere' },
      { file: 'LICENSES/GPL-3.0.txt', text: `the ${role} of the work` },
      { file: 'LICENSE', text: `the ${role}` },
      { file: 'packages/web/src/styles/amsy.css', text: `/* ${role} */` },
    ]);
    expect(found).toEqual([owner('docs/a.md:2'), owner('README.md:1')]);
  });

  it("finds no reference to the project's owner in what the snapshot would publish", () => {
    const tracked = git('ls-files');
    const ignored = new Set(
      git('check-attr', 'export-ignore', '--', ...tracked)
        .filter((line) => line.endsWith(': set'))
        .map((line) => line.split(': export-ignore')[0])
    );
    const files = tracked
      .filter((file) => !ignored.has(file) && fs.existsSync(path.join(REPO_ROOT, file)))
      .map((file) => ({ file, buffer: fs.readFileSync(path.join(REPO_ROOT, file)) }))
      .filter(({ buffer }) => !buffer.includes(0))
      .map(({ file, buffer }) => ({ file, text: buffer.toString('utf8') }));
    expect(files.length).toBeGreaterThan(100);
    expect(snapshot.findOwnerReferences(files)).toEqual([]);
  });
});

describe('public snapshot private paths', () => {
  it('refuses private files, the security audit among them, and a document nobody named public', () => {
    const exported = [
      'README.md',
      'SECURITY.md',
      'AGENTS.md',
      'docs/SECURITY.md',
      'docs/REVIEW.md',
      'docs/adr/0009-x.md',
      'docs/screenshots/mobile-1-home.png',
      'docs/HOSTING.md',
    ];
    expect(snapshot.privatePathProblems(exported)).toEqual([
      'AGENTS.md is private',
      'docs/SECURITY.md is private',
      'docs/REVIEW.md is not named public (PUBLIC_DOCS in scripts/public-snapshot.mjs)',
    ]);
  });

  it('keeps every private path out of git archive and has every document named public or private', () => {
    expect(snapshot.PRIVATE_PATHS).toContain('docs/SECURITY.md');
    expect(git('check-attr', 'export-ignore', '--', ...snapshot.PRIVATE_PATHS)).toEqual(
      snapshot.PRIVATE_PATHS.map((file) => `${file}: export-ignore: set`)
    );
    expect(snapshot.privatePathProblems(git('ls-files', 'docs').filter((file) => !snapshot.PRIVATE_PATHS.includes(file)))).toEqual([]);
  });
});
