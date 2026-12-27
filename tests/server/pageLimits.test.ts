/**
 * A page that takes its thread longer than the time limit, or more memory than the heap limit, is given up: the source
 * keeps its stored data, the run records why, and one line names the source and the limit.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import type { SyncSourceName } from '@wandelgang/shared';
import {
  getAllCanteenMenus,
  getAllCinemaScreenings,
  getAllLibraries,
  getAllSportCourses,
  getSyncStatuses,
} from '../../packages/server/src/db/cacheRepo.ts';
import { openDatabase } from '../../packages/server/src/db/database.ts';
import { pageLimits } from '../../packages/server/src/fetchers/pageTime.ts';
import {
  healthyUpstreams,
  hoursPage,
  mensaPage,
  SLOW_TO_PARSE,
  syncServiceFor,
  TU_HOME,
  tuPage,
  ukinoPage,
  type Upstreams,
} from './syncStubs.ts';

const dbs: Database.Database[] = [];
const limits = { ...pageLimits };
afterEach(() => {
  Object.assign(pageLimits, limits);
  vi.restoreAllMocks();
  while (dbs.length > 0) dbs.pop()?.close();
});

/** What each source holds. */
const STORED: Record<'mensa' | 'libraries' | 'cinema' | 'sports', (db: Database.Database) => unknown> = {
  mensa: (db) => [...getAllCanteenMenus(db).values()].flat().flatMap((menu) => menu.dishes.map((dish) => dish.title)),
  libraries: (db) => getAllLibraries(db).find((library) => library.name.includes('Historicum'))?.rawHoursText,
  cinema: (db) =>
    getAllCinemaScreenings(db)
      .map((screening) => screening.title)
      .sort((a, b) => a.localeCompare(b)),
  sports: (db) => getAllSportCourses(db).map((course) => course.title),
};
const status = (db: Database.Database, source: SyncSourceName) => getSyncStatuses(db).find((entry) => entry.source === source);

/** A run over healthy upstreams under the real limits, then one after `change` under `lowered` ones. */
async function runThenChange(source: keyof typeof STORED, change: Partial<Upstreams>, lowered: Partial<typeof pageLimits>) {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const db = openDatabase(':memory:', { seedRoomfinderData: false });
  dbs.push(db);
  const upstreams = healthyUpstreams();
  const sync = syncServiceFor(db, upstreams);
  await sync.refreshSource(source);
  const before = { stored: STORED[source](db), lastSuccessAt: status(db, source)?.lastSuccessAt };
  await new Promise((resolve) => setTimeout(resolve, 5));
  Object.assign(pageLimits, lowered);
  Object.assign(upstreams, change);
  const second = await sync.refreshSource(source);
  return { db, sync, second, before, logged };
}

// A healthy page is read in well under this on a loaded machine, and the slow page takes at least three times as long
const SHORT_MS = 2000;
const TOO_SLOW = 'Page took too long to read';

describe('a page that takes longer than the time limit', () => {
  it.each<[string, keyof typeof STORED, Partial<Upstreams>, string]>([
    ['a canteen page', 'mensa', { mensa: mensaPage('Neu') + SLOW_TO_PARSE }, TOO_SLOW],
    ['the hours page', 'libraries', { hours: hoursPage('Montag 3 – 4 Uhr') + SLOW_TO_PARSE }, TOO_SLOW],
    ['the U-Kino page', 'cinema', { ukino: ukinoPage('19.01.99: Neu') + SLOW_TO_PARSE }, `U-Kino: ${TOO_SLOW}`],
    ['the TU-Film homepage', 'cinema', { tuHome: TU_HOME + SLOW_TO_PARSE, tuProgram: tuPage('Neu') }, `der tu film: ${TOO_SLOW}`],
    [
      'a sports description',
      'sports',
      { sports: { results: [{ hits: [{ id: 1, title: 'Neu', description: SLOW_TO_PARSE }] }] } },
      TOO_SLOW,
    ],
  ])(
    'is given up: %s leaves the stored data and records it',
    async (_name, source, change, error) => {
      const { db, second, before, logged } = await runThenChange(source, change, { timeMs: SHORT_MS });
      expect(second).toEqual({ ok: false, itemCount: 0, error });
      expect(STORED[source](db)).toEqual(before.stored);
      expect(status(db, source)).toMatchObject({ lastError: error, lastSuccessAt: before.lastSuccessAt });
      expect(logged.mock.calls).toEqual([
        [`Sync of ${source}: reading a page took more than ${SHORT_MS} ms and was given up; its data stays as stored`],
      ]);
    },
    60_000
  );

  it.each<[keyof typeof STORED, Partial<Upstreams>]>([
    ['mensa', { mensa: mensaPage('Neu') + SLOW_TO_PARSE }],
    ['libraries', { hours: hoursPage('Montag 3 – 4 Uhr') + SLOW_TO_PARSE }],
  ])(
    'is not marked as seen: the next run of %s reads it again',
    async (source, change) => {
      const { sync } = await runThenChange(source, change, { timeMs: SHORT_MS });
      expect(await sync.refreshSource(source)).toMatchObject({ ok: false, error: TOO_SLOW });
    },
    60_000
  );
});

describe('a page that needs more memory than the heap limit', () => {
  it('ends its thread and not the server: the menus stay and the run records it', async () => {
    // 16 MB holds the thread and a small page (12 MB does). This page of 29,800 tags in 134 KB needs more than 24 MB, and
    // under 32 MB, so it stays small whatever the limit does
    const { db, second, before, logged } = await runThenChange(
      'mensa',
      { mensa: mensaPage('Neu') + '<b>x</b> '.repeat(14_900) },
      { heapMb: 16 }
    );
    expect(before.stored).toEqual(['Linsen']);
    expect(second).toEqual({ ok: false, itemCount: 0, error: 'Page needs too much memory' });
    expect(STORED.mensa(db)).toEqual(['Linsen']);
    expect(logged.mock.calls).toEqual([
      ['Sync of mensa: reading a page needed more than 16 MB and was given up; its data stays as stored'],
    ]);
  }, 60_000);

  it('reads a small page under that limit', async () => {
    const { second } = await runThenChange('mensa', { mensa: mensaPage('Neu') }, { heapMb: 16 });
    expect(second).toMatchObject({ ok: true });
  }, 60_000);
});
