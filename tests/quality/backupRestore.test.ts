/**
 * Putting a backup copy back (docs/HOSTING.md, "Backup"): the node program the procedure runs in the image, run here with
 * the repository's better-sqlite3 against a folder that stands for /app/data. A copy that cannot be read must leave the
 * database as it was; a sound one replaces it, and the database it replaces stays beside it.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const hosting = fs.readFileSync(path.join(REPO_ROOT, 'docs/HOSTING.md'), 'utf8');
const block = hosting.slice(hosting.indexOf('Putting a copy back'));
const program = /--entrypoint node [^\n]*-e '\n([\s\S]*?)'\n/.exec(block)?.[1] ?? '';

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length > 0) fs.rmSync(dirs.pop() ?? '', { recursive: true, force: true });
});

function dataFolder(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-restore-'));
  dirs.push(dir);
  return dir;
}

function database(file: string, marker: string): Buffer {
  const db = new Database(file);
  db.exec(`CREATE TABLE sync_status (source TEXT PRIMARY KEY); INSERT INTO sync_status VALUES ('${marker}')`);
  db.close();
  return fs.readFileSync(file);
}

const marker = (file: string) => {
  const db = new Database(file, { readonly: true });
  const row = db.prepare('SELECT source FROM sync_status').get() as { source: string };
  db.close();
  return row.source;
};

/** Runs the procedure's program with `input` on stdin, /app/data pointing at `data`. */
function restore(data: string, input: Buffer) {
  expect(program).toContain('/app/data/wandelgang.db');
  return spawnSync('node', ['-e', program.replaceAll('/app/data', data)], { cwd: REPO_ROOT, input, encoding: 'utf8' });
}

describe('putting a backup copy back', () => {
  it.each([
    ['nothing (a wrong name in the tar)', Buffer.alloc(0)],
    ['a file that is no database', Buffer.from('not a database at all')],
  ])('leaves the database as it was when the copy holds %s', (_case, input) => {
    const data = dataFolder();
    database(path.join(data, 'wandelgang.db'), 'old');
    const result = restore(data, input);
    expect(result.status).not.toBe(0);
    expect(marker(path.join(data, 'wandelgang.db'))).toBe('old');
    expect(fs.readdirSync(data).sort()).toEqual(['wandelgang.db']);
  });

  it('puts a sound copy in place and keeps the database it replaces', () => {
    const data = dataFolder();
    database(path.join(data, 'wandelgang.db'), 'old');
    const copy = database(path.join(dataFolder(), 'copy.db'), 'restored');
    const result = restore(data, copy);
    expect(result.status, result.stderr).toBe(0);
    expect(marker(path.join(data, 'wandelgang.db'))).toBe('restored');
    expect(marker(path.join(data, 'wandelgang.db.before-restore'))).toBe('old');
  });
});
