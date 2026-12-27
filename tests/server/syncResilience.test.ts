import { afterEach, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import {
  getAllCanteenMenus,
  getAllLibraries,
  getAllNewsArticles,
  getAllSportCourses,
  getSyncStatuses,
} from '../../packages/server/src/db/cacheRepo.ts';
import { openDatabase } from '../../packages/server/src/db/database.ts';
import {
  conditionalFetcher,
  hangingTranslator,
  healthyUpstreams,
  newsAnswer,
  newsDoc,
  pause,
  sportsAnswer,
  stubFetcher,
  syncServiceFor,
  type Upstreams,
} from './syncStubs.ts';

const dbs: Database.Database[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  while (dbs.length > 0) dbs.pop()?.close();
});
function open() {
  const db = openDatabase(':memory:', { seedRoomfinderData: false });
  dbs.push(db);
  return db;
}
const dishTitles = (db: Database.Database) =>
  [...getAllCanteenMenus(db).values()].flat().flatMap((menu) => menu.dishes.map((dish) => dish.title));
const status = (db: Database.Database, source: string) => getSyncStatuses(db).find((entry) => entry.source === source);
const succeeded = (db: Database.Database) =>
  getSyncStatuses(db)
    .filter((entry) => entry.lastSuccessAt !== null && entry.lastError === null)
    .map((entry) => entry.source);

/** Runs start() as the server does and returns what Node would have ended the process for. */
async function startAndCollectRejections(db: Database.Database, upstreams: Upstreams): Promise<string[]> {
  const previous = process.listeners('unhandledRejection');
  process.removeAllListeners('unhandledRejection');
  const rejections: string[] = [];
  process.on('unhandledRejection', (reason) => rejections.push(String(reason)));
  const service = syncServiceFor(db, upstreams, { fetchOnStartup: true });
  service.start();
  // One run per source: while the startup runs go on, refreshAll waits for them instead of starting more. A fixed pause
  // was too short when the whole suite ran on a loaded machine
  await service.refreshAll();
  await pause();
  process.removeAllListeners('unhandledRejection');
  for (const listener of previous) process.on('unhandledRejection', listener);
  return rejections;
}

const ALL = ['cinema', 'libraries', 'mensa', 'news', 'sports'];
const without = (source: string) => ALL.filter((name) => name !== source);
const nested = `<div id="primary"><ul><li>${'<b>'.repeat(5000)}x${'</b>'.repeat(5000)}</li></ul></div>`;

describe('a feed that cannot be read does not end the process', () => {
  it.each<[string, Partial<Upstreams>, string[]]>([
    ['two news entries with the same id', { news: newsAnswer(newsDoc('a', 'Eins'), newsDoc('a', 'Zwei')) }, ALL],
    ['the title "constructor"', { sports: sportsAnswer('constructor') }, ALL],
    ['the title "toString"', { sports: sportsAnswer('toString') }, ALL],
    ['the title "__proto__"', { sports: sportsAnswer('__proto__') }, ALL],
    ['5,000 nested tags in a cinema page', { ukino: nested }, without('cinema')],
  ])('%s', async (_name, trigger, stored) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const db = open();
    const rejections = await startAndCollectRejections(db, { ...healthyUpstreams(), ...trigger });
    expect(rejections).toEqual([]);
    expect(succeeded(db)).toEqual(stored);
  });

  it('keeps the first of two news entries with the same id', async () => {
    const db = open();
    const upstreams = { ...healthyUpstreams(), news: newsAnswer(newsDoc('a', 'Eins'), newsDoc('a', 'Zwei')) };
    await syncServiceFor(db, upstreams).refreshSource('news');
    expect(getAllNewsArticles(db).map((article) => article.title)).toEqual(['Eins']);
  });

  it('leaves a title that names an object property untranslated', async () => {
    const db = open();
    await syncServiceFor(db, { ...healthyUpstreams(), sports: sportsAnswer('constructor') }).refreshSource('sports');
    expect(getAllSportCourses(db)).toMatchObject([{ title: 'constructor', titleEn: null }]);
  });

  it("records a failed database write as that source's failed run", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const db = open();
    db.exec(`CREATE TRIGGER full_disk BEFORE INSERT ON news_articles BEGIN SELECT RAISE(ABORT, 'database or disk is full'); END`);
    const rejections = await startAndCollectRejections(db, healthyUpstreams());
    expect(rejections).toEqual([]);
    expect(succeeded(db)).toEqual(without('news'));
    expect(status(db, 'news')?.lastError).toBe('database or disk is full');
  });

  it('survives a database that takes no writes at all, not even the failure record', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const db = open();
    db.pragma('query_only = ON');
    expect(await startAndCollectRejections(db, healthyUpstreams())).toEqual([]);
  });
});

describe('a page counts as seen only once its data is stored', () => {
  it.each<[string, string | null]>([
    ['answers 304 to its ETag', '"v1"'],
    ['sends the same body again', null],
  ])('has the menu after a stop during translation and the next run, when the server %s', async (_name, etag) => {
    const db = open();
    const upstreams = healthyUpstreams();
    const fetcher = conditionalFetcher(upstreams, etag);
    const translator = { ...hangingTranslator, translateDeToEn: vi.fn(hangingTranslator.translateDeToEn) };
    void syncServiceFor(db, upstreams, { fetcher, translator }).refreshSource('mensa'); // stops here
    await vi.waitFor(() => expect(translator.translateDeToEn).toHaveBeenCalled(), { timeout: 10_000 });
    await syncServiceFor(db, upstreams, { fetcher }).refreshSource('mensa');
    expect(dishTitles(db)).toEqual(['Linsen']);
  });

  it('reads the hours page again after the write failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const db = open();
    const upstreams = healthyUpstreams();
    const sync = syncServiceFor(db, upstreams, { fetcher: conditionalFetcher(upstreams, '"v1"') });
    db.exec(`CREATE TRIGGER full_disk BEFORE INSERT ON libraries BEGIN SELECT RAISE(ABORT, 'database or disk is full'); END`);
    await sync.refreshSource('libraries');
    db.exec('DROP TRIGGER full_disk');
    await sync.refreshSource('libraries');
    const historicum = getAllLibraries(db).find((library) => library.name.includes('Historicum'));
    expect(historicum?.rawHoursText).toBe('Montag – Freitag 8 – 21 Uhr');
  });
});

describe('each source keeps its own run', () => {
  it('lets two ticks start a hanging source once and the others twice', async () => {
    // Only the refresh interval is faked: the pages are read on real threads, which need real time between the ticks
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const db = open();
    const upstreams = healthyUpstreams();
    const fetcher = stubFetcher(upstreams);
    const getText = vi.spyOn(fetcher, 'getText');
    const conditional = vi.spyOn(fetcher, 'getTextConditional');
    const news = vi.spyOn(fetcher, 'getJson');
    const sports = vi.spyOn(fetcher, 'postJson');
    // The sports run waits for its translation and never finishes
    const translator = {
      configuredModel: null,
      lookupCached: () => new Map<string, string>(),
      translateDeToEn: (texts: readonly string[]) =>
        texts.includes('Yoga') ? new Promise<never>(() => {}) : Promise.resolve(new Map<string, string>()),
    };
    const sync = syncServiceFor(db, upstreams, { fetcher, translator, refreshIntervalMinutes: 1 });
    // Joins the runs a tick has just started
    const finished = () => Promise.all((['mensa', 'libraries', 'cinema', 'news'] as const).map((source) => sync.refreshSource(source)));
    sync.start();
    vi.advanceTimersByTime(60_000);
    await finished();
    vi.advanceTimersByTime(60_000);
    await finished();
    sync.stop();
    vi.useRealTimers();
    const calls = (mock: { mock: { calls: [string, ...unknown[]][] } }, part: string) =>
      mock.mock.calls.filter(([url]) => url.includes(part)).length;
    expect({
      sports: sports.mock.calls.length,
      news: news.mock.calls.length,
      mensa: calls(conditional, 'speiseplan'),
      libraries: calls(conditional, 'ub.lmu.de'),
      cinema: calls(getText, 'u-kino'),
    }).toEqual({ sports: 1, news: 2, mensa: 2, libraries: 2, cinema: 2 });
  });
});
