/**
 * The backup export of the server at home (deploy/home/wandelgang-backup-export.sh, docs/HOSTING.md "Backup"), run
 * for real against a stand-in for docker: one "container" whose /app/data and /tmp are folders of the test, and whose
 * node is this machine's with the repository's better-sqlite3. Checks the tar on stdout, the copy in it, the cleanup,
 * the failures with one stderr line and no tar, and that only one run goes at a time.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const SCRIPT = path.join(REPO_ROOT, 'deploy/home/wandelgang-backup-export.sh');

// Paths under /app/ and /tmp/ are the container's: the stand-in moves them below FAKE_ROOT and runs the command
const FAKE_DOCKER = `#!/bin/bash
case "$1" in
  ps) [ -z "\${FAKE_CONTAINERS:-}" ] || printf '%s\\n' $FAKE_CONTAINERS; exit 0 ;;
  exec)
    shift
    if [ "$1" = -w ]; then shift 2; fi
    shift
    args=()
    for arg in "$@"; do
      case "$arg" in /app/*|/tmp/*) arg="$FAKE_ROOT$arg" ;; esac
      args+=("$arg")
    done
    cd "$REPO_ROOT" && exec "\${args[@]}" ;;
  *) echo "fake docker: unexpected $1" >&2; exit 2 ;;
esac
`;

let base: string;
let env: NodeJS.ProcessEnv;
let dataDir: string;
let containerTmp: string;
let hostTmp: string;

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-backup-test-'));
  const bin = path.join(base, 'bin');
  dataDir = path.join(base, 'root/app/data');
  containerTmp = path.join(base, 'root/tmp');
  hostTmp = path.join(base, 'host-tmp');
  for (const dir of [bin, dataDir, containerTmp, hostTmp]) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(bin, 'docker'), FAKE_DOCKER, { mode: 0o755 });
  env = {
    PATH: `${bin}:${process.env.PATH ?? ''}`,
    TMPDIR: hostTmp,
    FAKE_ROOT: path.join(base, 'root'),
    FAKE_CONTAINERS: 'c0ffee',
    REPO_ROOT,
  };
});

afterEach(() => {
  fs.rmSync(base, { recursive: true, force: true });
});

function runExport() {
  const result = spawnSync('bash', [SCRIPT], { env, encoding: 'buffer', timeout: 30_000 });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr.toString('utf8') };
}

/** A database in WAL mode like the server's, with rows that are only in the WAL while `writer` stays open. */
function serverDatabase(rows: number): Database.Database {
  const writer = new Database(path.join(dataDir, 'wandelgang.db'));
  writer.pragma('journal_mode = WAL');
  writer.pragma('wal_autocheckpoint = 0');
  writer.exec('CREATE TABLE translation_cache (key TEXT PRIMARY KEY, value TEXT)');
  const insert = writer.prepare('INSERT INTO translation_cache VALUES (?, ?)');
  for (let index = 0; index < rows; index += 1) insert.run(`key-${index}`, `value-${index}`);
  return writer;
}

function expectCleanedUp(): void {
  expect(fs.readdirSync(containerTmp)).toEqual([]);
  expect(fs.readdirSync(hostTmp)).toEqual([]);
}

describe('wandelgang-backup-export', () => {
  it('writes a tar holding only a checked single-file copy, rows still in the WAL included', () => {
    const writer = serverDatabase(300);
    try {
      const result = runExport();
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);

      const listed = spawnSync('tar', ['-tf', '-'], { input: result.stdout, encoding: 'utf8' });
      expect(listed.stdout.trim().split('\n')).toEqual(['wandelgang.db']);
      const restored = path.join(base, 'restored');
      fs.mkdirSync(restored);
      spawnSync('tar', ['-xf', '-', '-C', restored], { input: result.stdout });
      const copy = new Database(path.join(restored, 'wandelgang.db'), { readonly: true });
      try {
        expect(copy.prepare('SELECT count(*) AS n FROM translation_cache').get()).toEqual({ n: 300 });
        expect(copy.pragma('journal_mode', { simple: true })).toBe('delete');
        expect(copy.pragma('integrity_check', { simple: true })).toBe('ok');
      } finally {
        copy.close();
      }
      expect(fs.readdirSync(restored)).toEqual(['wandelgang.db']);
      expectCleanedUp();
    } finally {
      writer.close();
    }
  });

  it('fails with one line and no tar when the container is not running', () => {
    env.FAKE_CONTAINERS = '';
    const result = runExport();
    expect(result.status).toBe(1);
    expect(result.stdout).toHaveLength(0);
    expect(result.stderr).toBe('wandelgang-backup-export: the wandelgang container is not running\n');
  });

  it('fails when more than one container answers', () => {
    env.FAKE_CONTAINERS = 'c0ffee beef00';
    const result = runExport();
    expect(result.status).toBe(1);
    expect(result.stderr).toBe('wandelgang-backup-export: more than one wandelgang container is running\n');
  });

  it('refuses a missing or broken database with one line, no tar and nothing left behind', () => {
    const missing = runExport();
    expect(missing.status).toBe(1);
    expect(missing.stdout).toHaveLength(0);
    expect(missing.stderr).toMatch(/^wandelgang-backup-export: the copy failed: no database at .*wandelgang\.db \n$/);
    expectCleanedUp();

    // A valid header followed by garbage: SQLite gives up on it, and so does the export
    fs.writeFileSync(path.join(dataDir, 'wandelgang.db'), Buffer.concat([Buffer.from('SQLite format 3\0'), Buffer.alloc(8192, 7)]));
    const broken = runExport();
    expect(broken.status).toBe(1);
    expect(broken.stdout).toHaveLength(0);
    expect(broken.stderr).toMatch(/^wandelgang-backup-export: the copy failed: .+\n$/);
    expect(broken.stderr.split('\n')).toHaveLength(2);
    expectCleanedUp();
  });

  it('lets only one run go at a time', async () => {
    // flock(1) holds the script's own lock (-o: only flock itself, so ending its process group frees it at once)
    const holder = spawn('flock', ['-o', SCRIPT, 'sh', '-c', 'echo locked; exec sleep 20'], {
      detached: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    try {
      await new Promise<void>((resolve) => holder.stdout.once('data', () => resolve()));
      const result = runExport();
      expect(result.status).toBe(75);
      expect(result.stdout).toHaveLength(0);
      expect(result.stderr).toBe('wandelgang-backup-export: a backup is already running\n');
    } finally {
      if (holder.pid !== undefined) process.kill(-holder.pid, 'SIGTERM');
    }
  });
});
