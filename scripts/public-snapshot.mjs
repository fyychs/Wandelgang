#!/usr/bin/env node
/**
 * Makes the public mirror's snapshot of the current release (shared rule S44: a public repository is a mirror).
 * Development happens in the private repository; the public one gets one fresh commit per release.
 *
 *   node scripts/public-snapshot.mjs <clone-of-the-public-repo> --author "Name <public@address>"
 *
 * 1. Refuses uncommitted changes, so the snapshot is exactly a commit of the private repository.
 * 2. Exports HEAD with `git archive`, which leaves out every path marked export-ignore in .gitattributes.
 * 3. Refuses when a private path is in the export, when a file names something listed in the private names file
 *    (scripts/public-snapshot.names, export-ignored: the list itself must not be published; only the copyright line
 *    that ends LICENSE may name the copyright holder), when a project file refers to the project's owner in the third
 *    person (third-party files and license texts aside), when a file holds an absolute home path, when a link points
 *    outside, when a file or path holds an old name outside the allowlist of scripts/old-names.mjs (the name test
 *    checks the same list), or when gitleaks finds a secret.
 * 4. Replaces the clone's branch with one new root commit of the export, with the given author: the mirror carries no
 *    history, so a release never leaves an earlier tree reachable from its branch. It never pushes; the branch is
 *    force-pushed by hand once the release is approved.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { forbiddenOldNames } from './old-names.mjs';

const root = path.resolve(import.meta.dirname, '..');
export const PRIVATE_PATHS = ['AGENTS.md', 'docs/HANDOFF.md', 'docs/SECURITY.md', 'docs/THREAT_MODEL.md', 'scripts/public-snapshot.names'];
// Audit reports name open findings until their repair is live (audit method, step 7), so the folder stays private as a
// whole, also for a report not written yet
export const PRIVATE_FOLDERS = ['docs/audits/'];
// Every document under docs/ is named here or in PRIVATE_PATHS, so a new one (a review, an audit, a hand-off) reaches
// the mirror only once someone decided it is public; the folders in PUBLIC_DOC_FOLDERS are public as a whole
export const PUBLIC_DOC_FOLDERS = ['docs/adr/', 'docs/screenshots/'];
export const PUBLIC_DOCS = [
  'ARCHITECTURE.md',
  'CATALOG.md',
  'CHANGELOG.md',
  'DESIGN_SYSTEM.md',
  'GLOSSARY_DE.md',
  'HOSTING.md',
  'MENSA_MARKERS.md',
  'PRIVACY.md',
  'TESTING.md',
  'THIRD_PARTY.md',
].map((name) => `docs/${name}`);
const NAMES_FILE = path.join(root, 'scripts/public-snapshot.names');
const ABSOLUTE_HOME = /(^|[\s'"`(=])\/(home|Users|root)\/[A-Za-z0-9._-]+/;
// The same in every project: the copyright holder is named once, in the copyright line that ends LICENSE ("Copyright
// (C) <year> <holder>", without an address, after the unchanged license text, so GitHub still detects the license), and
// nowhere else in the repository
const LICENSE_HOLDER_LINE = /^Copyright \(C\) \d{4}(?:-\d{4})? [^@<>/:]+$/;

/** The index of LICENSE's copyright line when it is the file's last non-empty line, or -1. */
function licenseHolderLineIndex(file, lines) {
  if (file !== 'LICENSE') return -1;
  let last = lines.length - 1;
  while (last >= 0 && lines[last].trim() === '') last -= 1;
  return last >= 0 && LICENSE_HOLDER_LINE.test(lines[last]) ? last : -1;
}

// Public files speak neutrally (the README may use the first person) and never refer to the project's owner in the third
// person by role; the word is built from parts so this script does not refuse itself
const OWNER_ROLE = new RegExp(`\\b${['main', 'tainers?'].join('')}\\b`, 'i');
// Third-party files and license texts keep their own wording
export const THIRD_PARTY_FILES = [
  'LICENSE',
  'LICENSES/',
  'package-lock.json',
  'packages/server/src/data/roomfinder.json',
  'packages/web/src/styles/amsy.css',
];

/** Lists every line of the project's own text files that refers to the project's owner in the third person by role. */
export function findOwnerReferences(files) {
  const found = [];
  for (const { file, text } of files) {
    if (THIRD_PARTY_FILES.some((entry) => (entry.endsWith('/') ? file.startsWith(entry) : file === entry))) continue;
    text.split('\n').forEach((line, index) => {
      if (OWNER_ROLE.test(line)) found.push(`${file}:${index + 1} refers to the project's owner in the third person`);
    });
  }
  return found;
}
const GITLEAKS_IMAGE = 'ghcr.io/gitleaks/gitleaks:v8.28.0';

/** Reads one regular expression per line from the private names file; blank lines and # comments are skipped. */
export function readNamePatterns(text) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'))
    .map((line) => new RegExp(line));
}

/** Lists the paths of an export that must not be published: a private path, or a document nobody named public. */
export function privatePathProblems(paths) {
  return paths.flatMap((file) => {
    if (PRIVATE_PATHS.includes(file) || PRIVATE_FOLDERS.some((folder) => file.startsWith(folder))) return [`${file} is private`];
    const document = file.startsWith('docs/') && !PUBLIC_DOC_FOLDERS.some((folder) => file.startsWith(folder));
    if (document && !PUBLIC_DOCS.includes(file)) return [`${file} is not named public (PUBLIC_DOCS in scripts/public-snapshot.mjs)`];
    return [];
  });
}

/**
 * Lists every leak in the given text files: a private name or an absolute home path, with file and line. The copyright
 * line that ends LICENSE may name the copyright holder.
 */
export function findLeaks(files, patterns) {
  const leaks = [];
  for (const { file, text } of files) {
    const lines = text.split('\n');
    const holderLine = licenseHolderLineIndex(file, lines);
    lines.forEach((line, index) => {
      for (const pattern of index === holderLine ? [] : patterns) {
        if (pattern.test(line)) leaks.push(`${file}:${index + 1} names ${pattern.source}`);
      }
      if (ABSOLUTE_HOME.test(line)) leaks.push(`${file}:${index + 1} holds an absolute home path`);
    });
  }
  return leaks;
}

function git(args, cwd = root) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
}

function walk(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full, base);
    return [{ full, file: path.relative(base, full), link: entry.isSymbolicLink() }];
  });
}

function runGitleaks(dir) {
  const tools = [
    ['gitleaks', ['detect', '--no-git', '--source', dir, '--redact', '--no-banner']],
    [
      'podman',
      ['run', '--rm', '-v', `${dir}:/scan:ro,Z`, GITLEAKS_IMAGE, 'detect', '--no-git', '--source', '/scan', '--redact', '--no-banner'],
    ],
    [
      'docker',
      ['run', '--rm', '-v', `${dir}:/scan:ro`, GITLEAKS_IMAGE, 'detect', '--no-git', '--source', '/scan', '--redact', '--no-banner'],
    ],
  ];
  for (const [tool, args] of tools) {
    try {
      execFileSync(tool, ['--version'], { stdio: 'ignore' });
    } catch {
      continue; // Not installed here; the next tool may be.
    }
    execFileSync(tool, args, { stdio: 'inherit' }); // Exits non-zero on a finding, which stops the snapshot.
    return;
  }
  throw new Error('gitleaks is not available (neither installed nor through podman or docker).');
}

/**
 * Compares the exported files with the snapshot's index: `missing` are exported files the index lacks (for example ones
 * the export's own .gitignore matched), `extra` are indexed files the export does not hold (for example an ignored
 * leftover in the clone that --force picked up).
 */
export function snapshotMismatch(exported, staged) {
  const exportedSet = new Set(exported);
  const stagedSet = new Set(staged);
  return {
    missing: exported.filter((file) => !stagedSet.has(file)).sort(),
    extra: staged.filter((file) => !exportedSet.has(file)).sort(),
  };
}

/**
 * Replaces the clone's branch with one new root commit of the export (S44: one fresh commit, no history) and returns the
 * branch. It adds with --force, since the export's own .gitignore must not decide what is published (a data/ pattern
 * once dropped 18 of 284 files from another project's snapshot), and refuses before committing unless the index holds
 * exactly the exported files; the clone then goes back to its branch.
 */
export function commitSnapshot(clone, exportDir, { name, email, version }) {
  const branch = git(['symbolic-ref', '--short', 'HEAD'], clone);
  git(['checkout', '-q', '--orphan', 'wandelgang-snapshot'], clone);
  git(['rm', '-rqf', '--ignore-unmatch', '--', '.'], clone);
  execFileSync('cp', ['-a', `${exportDir}/.`, clone]);
  git(['add', '--all', '--force', '--', '.'], clone);

  const exported = walk(exportDir).map(({ file }) => file);
  const staged = git(['ls-files', '-z'], clone).split('\0').filter(Boolean);
  const { missing, extra } = snapshotMismatch(exported, staged);
  if (missing.length > 0 || extra.length > 0) {
    git(['checkout', '-qf', branch], clone);
    git(['clean', '-fdq'], clone);
    throw new Error(
      `The snapshot index holds ${staged.length} files, the export ${exported.length}; ` +
        `missing: ${missing.join(', ') || 'none'}; extra: ${extra.join(', ') || 'none'}`
    );
  }

  execFileSync(
    'git',
    [
      '-c',
      `user.name=${name}`,
      '-c',
      `user.email=${email}`,
      'commit',
      '-q',
      '-m',
      `release: Wandelgang ${version}`,
      '-m',
      `Snapshot of Wandelgang ${version}. Development happens in a private repository; each release replaces this mirror with one commit.`,
    ],
    { cwd: clone, stdio: 'inherit' }
  );
  git(['branch', '-M', branch], clone);
  if (git(['rev-list', '--count', 'HEAD'], clone) !== '1') throw new Error(`${clone}: the snapshot is not the branch's only commit.`);
  return branch;
}

function main() {
  const args = process.argv.slice(2);
  const target = args.find((arg, index) => !arg.startsWith('--') && args[index - 1] !== '--author');
  const author = args[args.indexOf('--author') + 1];
  const authorMatch = /^(.+) <([^>]+@[^>]+)>$/.exec(author ?? '');
  if (!target || !args.includes('--author') || !authorMatch) {
    console.error('Usage: node scripts/public-snapshot.mjs <clone-of-the-public-repo> --author "Name <public@address>"');
    process.exit(64);
  }
  if (git(['status', '--porcelain']).length > 0) throw new Error('Uncommitted changes: commit them first.');
  if (!fs.existsSync(NAMES_FILE)) throw new Error('scripts/public-snapshot.names is missing; it lists what must never be published.');
  const clone = path.resolve(target);
  if (!fs.existsSync(path.join(clone, '.git'))) throw new Error(`${clone} is not a git clone of the public repository.`);
  if (git(['status', '--porcelain'], clone).length > 0) throw new Error(`${clone} has uncommitted changes.`);

  const exportDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-snapshot-'));
  try {
    execFileSync('sh', ['-c', 'git archive --format=tar HEAD | tar -x -C "$1"', 'sh', exportDir], { cwd: root, stdio: 'inherit' });
    const files = walk(exportDir);
    const problems = privatePathProblems(files.map(({ file }) => file));
    for (const { full, file, link } of files) {
      if (link && path.isAbsolute(fs.readlinkSync(full))) problems.push(`${file} links to an absolute path`);
    }
    // Binary files keep an empty text, so the old-name check still sees their paths
    const contents = files
      .filter(({ link }) => !link)
      .map(({ full, file }) => {
        const buffer = fs.readFileSync(full);
        const binary = buffer.includes(0);
        return { file, binary, text: binary ? '' : buffer.toString('utf8') };
      });
    problems.push(
      ...findLeaks(
        contents.filter(({ binary }) => !binary),
        readNamePatterns(fs.readFileSync(NAMES_FILE, 'utf8'))
      )
    );
    problems.push(...findOwnerReferences(contents.filter(({ binary }) => !binary)));
    problems.push(...forbiddenOldNames(contents));
    if (problems.length > 0) throw new Error(`Snapshot refused:\n${problems.join('\n')}`);
    runGitleaks(exportDir);

    const version = fs.readFileSync(path.join(root, 'VERSION'), 'utf8').trim();
    const [, name, email] = authorMatch;
    const branch = commitSnapshot(clone, exportDir, { name, email, version });
    console.log(
      `Committed the snapshot of ${version} in ${clone} as the only commit of ${branch}. Review it, then replace the mirror's ` +
        `branch yourself: git push --force-with-lease origin ${branch}. This script never pushes.`
    );
  } finally {
    fs.rmSync(exportDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
