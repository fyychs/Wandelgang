#!/usr/bin/env node
/**
 * Old names and the only places they may still stand (the rename of 2026-12-02). Wandelgang's former
 * project name and the name of the app it replaces are forbidden everywhere else: the name test
 * (tests/quality/oldNames.test.ts) checks every file of the repository, paths included, and the public snapshot
 * (scripts/public-snapshot.mjs) refuses an export that holds one outside this list.
 *
 *   node scripts/old-names.mjs     prints every occurrence with the reason that allows it, and the counts
 *
 * This file itself is on the list, since it has to spell the patterns out.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const OLD_NAMES = [
  // The project's former name in every spelling: "LMU Studentes", lmu-studentes, LMU_Studentes, studentes_* keys
  { name: 'former project name', pattern: /studentes/gi },
  // The app Wandelgang replaces; "LMU students" (the people) is no name and passes
  { name: 'replaced app', pattern: /LMU[ _-]?Students|lmu[_-]?students/g },
  // That app's developers and their repositories
  { name: "replaced app's developers", pattern: /lmu[-_]devs|lmu_app/gi },
];

/** Where an old name may stand: whole files, or only lines that match `line`. Every path must still need its entry. */
export const ALLOWED = [
  {
    reason: 'history: the changelog records the rename and the disclaimer as they happened',
    paths: ['docs/CHANGELOG.md'],
  },
  {
    reason: 'the GPL-3.0 attribution of the Roomfinder seed, which its license requires',
    paths: ['docs/THIRD_PARTY.md'],
    line: /lmu-devs\/lmu_app_backend/,
  },
  {
    reason: 'the disclaimer, once in the welcome card and once in Settings (the one deliberate exception), its translations and tests',
    paths: [
      'packages/web/src/features/home/WelcomeNotice.tsx',
      'packages/web/src/features/settings/SettingsDataTab.tsx',
      'packages/web/src/locales/de/messages.po',
      'packages/web/src/locales/en/messages.po',
      'packages/web/src/locales/pseudo/messages.po',
      'tests/web/settingsLegal.test.tsx',
      'tests/web/welcomeNotice.test.tsx',
    ],
    line: /not affiliated with LMU Munich or LMU Students|noch mit LMU Students verbunden/,
  },
  {
    reason: 'this list, which spells the patterns out',
    paths: ['scripts/old-names.mjs'],
  },
];

/** Every occurrence of an old name in the given files, path included (line 0), with the reason that allows it or null. */
export function findOldNames(files, allowed = ALLOWED) {
  const hits = [];
  for (const { file, text } of files) {
    [file, ...text.split('\n')].forEach((line, index) => {
      for (const { name, pattern } of OLD_NAMES) {
        for (const match of line.matchAll(pattern)) {
          // A path is never allowed: no file may carry an old name in its name
          const entry = index === 0 ? undefined : allowed.find((item) => item.paths.includes(file) && (!item.line || item.line.test(line)));
          const where = index === 0 ? `${file} (path)` : `${file}:${index}`;
          hits.push({ where, file, name, match: match[0], reason: entry?.reason ?? null });
        }
      }
    });
  }
  return hits;
}

/** Allowlist paths that no longer hold an occurrence their entry allows, so the list stays exact. */
export function unusedAllowances(hits, allowed = ALLOWED) {
  const used = new Set(hits.filter((hit) => hit.reason !== null).map((hit) => `${hit.reason}\n${hit.file}`));
  return allowed.flatMap((item) =>
    item.paths.filter((file) => !used.has(`${item.reason}\n${file}`)).map((file) => `${file}: ${item.reason}`)
  );
}

/** One line per occurrence the list does not allow. */
export function forbiddenOldNames(files) {
  return findOldNames(files)
    .filter((hit) => hit.reason === null)
    .map((hit) => `${hit.where} names the ${hit.name} ("${hit.match}")`);
}

/** The repository's files (tracked and new, not ignored); binary files are checked by path only. */
export function repoFiles(root) {
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
  return [...new Set(listed.split('\0').filter(Boolean))].flatMap((file) => {
    const full = path.join(root, file);
    if (!fs.existsSync(full) || fs.lstatSync(full).isSymbolicLink()) return [];
    const buffer = fs.readFileSync(full);
    return [{ file, text: buffer.includes(0) ? '' : buffer.toString('utf8') }];
  });
}

function main() {
  const hits = findOldNames(repoFiles(path.resolve(import.meta.dirname, '..')));
  const forbidden = hits.filter((hit) => hit.reason === null);
  const perReason = new Map();
  for (const hit of hits) if (hit.reason !== null) perReason.set(hit.reason, (perReason.get(hit.reason) ?? 0) + 1);
  for (const hit of forbidden) console.log(`${hit.where}: "${hit.match}" (${hit.name}) is not allowed`);
  for (const [reason, count] of perReason) console.log(`${String(count).padStart(4)} allowed: ${reason}`);
  const unused = unusedAllowances(hits);
  for (const entry of unused) console.log(`unused allowance: ${entry}`);
  console.log(`${hits.length} occurrences, ${hits.length - forbidden.length} allowed, ${forbidden.length} forbidden`);
  if (forbidden.length > 0 || unused.length > 0) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
