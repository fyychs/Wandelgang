/**
 * The public mirror's leak check (scripts/public-snapshot.mjs, shared rule S44): private names from the names file
 * and absolute home paths are found per line, while ordinary text passes; private files and documents nobody named
 * public are refused, and every private path stays out of `git archive`. The examples use made-up names, since this
 * test is published too.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

type Leaks = (files: { file: string; text: string }[], patterns: RegExp[]) => string[];
type Patterns = (text: string) => RegExp[];
type PathProblems = (paths: string[]) => string[];
type OwnerReferences = (files: { file: string; text: string }[]) => string[];
type CommitSnapshot = (clone: string, exportDir: string, author: { name: string; email: string; version: string }) => string;

// A plain module path keeps TypeScript from asking for declarations of the .mjs script; the shape is asserted here
const scriptPath = '../../scripts/public-snapshot.mjs';
const snapshot = (await import(scriptPath)) as {
  findLeaks: Leaks;
  readNamePatterns: Patterns;
  privatePathProblems: PathProblems;
  findOwnerReferences: OwnerReferences;
  snapshotMismatch: (exported: string[], staged: string[]) => { missing: string[]; extra: string[] };
  commitSnapshot: CommitSnapshot;
  PRIVATE_PATHS: string[];
  PRIVATE_FOLDERS: string[];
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

describe('public snapshot commit', () => {
  const author = { name: 'Test Author', email: 'test@example.org', version: '9.9.9' };
  const inDir = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

  it('lists exported files the index lacks and indexed files the export does not hold', () => {
    expect(snapshot.snapshotMismatch(['b.txt', 'src/data/seed.json', 'a.txt'], ['a.txt', 'b.txt'])).toEqual({
      missing: ['src/data/seed.json'],
      extra: [],
    });
    expect(snapshot.snapshotMismatch(['a.txt'], ['a.txt', 'node_modules/x.js'])).toEqual({ missing: [], extra: ['node_modules/x.js'] });
    expect(snapshot.snapshotMismatch(['a.txt'], ['a.txt'])).toEqual({ missing: [], extra: [] });
  });

  // Another project's export ignored data/ in its own .gitignore, and a plain `git add -A` dropped its src/data/ files
  it("commits every exported file even when the export's own .gitignore matches some of them", () => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-snapshot-test-'));
    try {
      const clone = path.join(work, 'clone');
      const exportDir = path.join(work, 'export');
      fs.mkdirSync(clone);
      inDir(clone, 'init', '-q', '-b', 'main');
      fs.writeFileSync(path.join(clone, 'old.txt'), 'the previous release\n');
      inDir(clone, 'add', 'old.txt');
      inDir(clone, '-c', 'user.name=Test', '-c', 'user.email=test@example.org', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'old');

      fs.mkdirSync(path.join(exportDir, 'src/data'), { recursive: true });
      fs.writeFileSync(path.join(exportDir, '.gitignore'), 'data/\n');
      fs.writeFileSync(path.join(exportDir, 'README.md'), '# Test\n');
      fs.writeFileSync(path.join(exportDir, 'src/data/seed.json'), '{}\n');

      expect(snapshot.commitSnapshot(clone, exportDir, author)).toBe('main');
      expect(inDir(clone, 'ls-tree', '-r', '--name-only', 'HEAD').split('\n')).toEqual(['.gitignore', 'README.md', 'src/data/seed.json']);
      expect(inDir(clone, 'rev-list', '--count', 'HEAD')).toBe('1');
      expect(inDir(clone, 'log', '-1', '--format=%an <%ae> | %s')).toBe('Test Author <test@example.org> | release: Wandelgang 9.9.9');
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  });

  it('refuses an ignored leftover in the clone that --force would publish, and leaves the branch as it was', () => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-snapshot-test-'));
    try {
      const clone = path.join(work, 'clone');
      const exportDir = path.join(work, 'export');
      fs.mkdirSync(clone);
      inDir(clone, 'init', '-q', '-b', 'main');
      fs.writeFileSync(path.join(clone, 'old.txt'), 'the previous release\n');
      inDir(clone, 'add', 'old.txt');
      inDir(clone, '-c', 'user.name=Test', '-c', 'user.email=test@example.org', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'old');
      const before = inDir(clone, 'rev-parse', 'HEAD');
      fs.appendFileSync(path.join(clone, '.git/info/exclude'), 'node_modules/\n');
      fs.mkdirSync(path.join(clone, 'node_modules'));
      fs.writeFileSync(path.join(clone, 'node_modules/leftover.js'), '\n');

      fs.mkdirSync(exportDir);
      fs.writeFileSync(path.join(exportDir, 'README.md'), '# Test\n');

      expect(() => snapshot.commitSnapshot(clone, exportDir, author)).toThrow(/extra: node_modules\/leftover\.js/);
      expect(inDir(clone, 'symbolic-ref', '--short', 'HEAD')).toBe('main');
      expect(inDir(clone, 'rev-parse', 'HEAD')).toBe(before);
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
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
      'docs/THREAT_MODEL.md',
      'docs/audits/2026-12-23-wandelgang.md',
    ];
    expect(snapshot.privatePathProblems(exported)).toEqual([
      'AGENTS.md is private',
      'docs/SECURITY.md is private',
      'docs/REVIEW.md is not named public (PUBLIC_DOCS in scripts/public-snapshot.mjs)',
      'docs/THREAT_MODEL.md is private',
      'docs/audits/2026-12-23-wandelgang.md is private',
    ]);
  });

  it('leaves the threat model and every audit report out of git archive, also one not written yet', () => {
    const reports = ['docs/audits/2026-12-23-wandelgang.md', 'docs/audits/2027-06-01-security.md'];
    expect(git('check-attr', 'export-ignore', '--', 'docs/THREAT_MODEL.md', ...reports)).toEqual(
      ['docs/THREAT_MODEL.md', ...reports].map((file) => `${file}: export-ignore: set`)
    );
  });

  it('keeps every private path out of git archive and has every document named public or private', () => {
    expect(snapshot.PRIVATE_PATHS).toContain('docs/SECURITY.md');
    expect(git('check-attr', 'export-ignore', '--', ...snapshot.PRIVATE_PATHS)).toEqual(
      snapshot.PRIVATE_PATHS.map((file) => `${file}: export-ignore: set`)
    );
    const isPrivate = (file: string) =>
      snapshot.PRIVATE_PATHS.includes(file) || snapshot.PRIVATE_FOLDERS.some((folder) => file.startsWith(folder));
    expect(snapshot.privatePathProblems(git('ls-files', 'docs').filter((file) => !isPrivate(file)))).toEqual([]);
  });
});
