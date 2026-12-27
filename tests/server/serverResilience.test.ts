/**
 * The real entry point (index.ts) with a stubbed global fetch and a temporary database: it listens on 127.0.0.1, and
 * nothing leaves this process.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { getAllNewsArticles, getAllSportCourses, getSyncStatuses } from '../../packages/server/src/db/cacheRepo.ts';
import { openDatabase } from '../../packages/server/src/db/database.ts';
import { healthyUpstreams, newsAnswer, newsDoc, sportsAnswer, TU_HOME } from './syncStubs.ts';

const BEFORE = '2000-01-01T00:00:00.000Z';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-server-'));
const databasePath = path.join(dir, 'wandelgang.db');

const upstreams = {
  ...healthyUpstreams(),
  news: newsAnswer(newsDoc('a', 'Eins'), newsDoc('a', 'Zwei')),
  sports: sportsAnswer('constructor'),
  ukino: `<div id="primary"><ul><li>${'<b>'.repeat(5000)}x${'</b>'.repeat(5000)}</li></ul></div>`,
};

function answerFor(url: string): string {
  if (url.includes('u-kino')) return upstreams.ukino;
  if (url.includes('unifilm')) return upstreams.hm ?? '';
  if (url.includes('/program/')) return upstreams.tuProgram ?? '';
  if (url.includes('tu-film')) return TU_HOME;
  if (url.includes('ub.lmu.de')) return upstreams.hours;
  if (url.includes('studierendenwerk')) return upstreams.mensa;
  if (url.includes('multi-search')) return JSON.stringify(upstreams.sports);
  if (url.includes('lmu.de/api')) return JSON.stringify(upstreams.news);
  return '';
}

const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
const sigterm = process.listeners('SIGTERM');

afterAll(async () => {
  // index.ts's own shutdown closes the listener and the database
  for (const listener of process.listeners('SIGTERM')) {
    if (!sigterm.includes(listener)) listener('SIGTERM');
  }
  await vi.waitUntil(() => exit.mock.calls.length > 0);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('the server process', () => {
  it('stays up and stores the other sources when feeds repeat an id, name an object property or nest 5,000 tags', async () => {
    const seed = openDatabase(databasePath, { seedRoomfinderData: false });
    seed.prepare('UPDATE sync_status SET last_success_at = ?').run(BEFORE);
    seed.close();
    vi.stubGlobal('fetch', async (url: string) => new Response(answerFor(url)));
    vi.stubEnv('DATABASE_PATH', databasePath);
    vi.stubEnv('HOST', '127.0.0.1');
    vi.stubEnv('PORT', '0');
    vi.stubEnv('FETCH_ON_STARTUP', 'true');
    vi.stubEnv('LLM_API_KEY', '');
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const previous = process.listeners('unhandledRejection');
    process.removeAllListeners('unhandledRejection');
    const rejections: string[] = [];
    process.on('unhandledRejection', (reason) => rejections.push(String(reason)));

    await import('../../packages/server/src/index.ts');
    const db = openDatabase(databasePath, { seedRoomfinderData: false });
    const attempted = () => getSyncStatuses(db).every((source) => source.lastAttemptAt !== null);
    // The mensa run reads 31 canteen pages, each on a thread that starts for it: 10 s and more with the whole suite running
    await vi.waitFor(() => expect(rejections.length > 0 || attempted()).toBe(true), { timeout: 25_000 });
    process.removeAllListeners('unhandledRejection');
    for (const listener of previous) process.on('unhandledRejection', listener);

    expect(rejections).toEqual([]);
    expect(exit).not.toHaveBeenCalled();
    const statuses = Object.fromEntries(getSyncStatuses(db).map((source) => [source.source, source]));
    for (const source of ['mensa', 'libraries', 'sports', 'news']) {
      expect(statuses[source]?.lastError, source).toBeNull();
      expect(Date.parse(statuses[source]?.lastSuccessAt ?? BEFORE), source).toBeGreaterThan(Date.parse(BEFORE));
    }
    expect(statuses['cinema']).toMatchObject({ lastSuccessAt: BEFORE, lastError: expect.stringContaining('stack') as string });
    expect(getAllNewsArticles(db)).toHaveLength(1);
    expect(getAllSportCourses(db)).toHaveLength(1);
    db.close();
  });
});
