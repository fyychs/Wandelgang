/**
 * The German menus and library notes are stored before the model answers, and the English is added to the stored rows
 * when it arrives (ADR 0003). The model is a stub that answers when the test lets it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import type { CanteenWithMenus, Library } from '@wandelgang/shared';
import { createApp } from '../../packages/server/src/app.ts';
import { loadServerConfig } from '../../packages/server/src/config.ts';
import { getAllCanteenMenus, getAllLibraries, getSyncStatuses } from '../../packages/server/src/db/cacheRepo.ts';
import { openDatabase } from '../../packages/server/src/db/database.ts';
import { storeCachedTranslations } from '../../packages/server/src/db/translationCacheRepo.ts';
import { createCachedTranslator, type TranslationBackend } from '../../packages/server/src/fetchers/translator.ts';
import {
  conditionalFetcher,
  healthyUpstreams,
  hoursPage,
  mensaPage,
  oneCanteenCatalog,
  syncServiceFor,
  type Upstreams,
} from './syncStubs.ts';

const NOW = '2026-12-19T08:00:00.000Z';

/**
 * Waits for what a run does after its page was read. Each page is read on a thread of its own (ADR 0008), which starts from
 * the TypeScript sources and, under coverage on a loaded machine, takes more than vi.waitFor's default second.
 */
const settled = <T>(check: () => T) => vi.waitFor(check, { timeout: 15_000 });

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

/** A model that keeps every request until the test answers it or lets it fail. */
function heldModel() {
  const requests: { texts: readonly string[]; answer: () => void; fail: () => void }[] = [];
  const backend: TranslationBackend = {
    name: 'llm:test',
    translateBatch: (texts) =>
      new Promise((resolve, reject) => {
        requests.push({
          texts,
          answer: () => resolve(new Map(texts.map((text) => [text, `EN ${text}`]))),
          fail: () => reject(new Error('the model is down')),
        });
      }),
  };
  return { backend, requests };
}

function setup(upstreams: Upstreams, db = open()) {
  const model = heldModel();
  const sync = syncServiceFor(db, upstreams, { translator: createCachedTranslator(db, model.backend) });
  const config = loadServerConfig({ NODE_ENV: 'test' });
  const app = createApp({ db, config, syncService: sync, catalogStore: oneCanteenCatalog() });
  return { db, sync, model, app };
}

type Texts = [string | null, string | null][];
const dishTexts = (menus: CanteenWithMenus['menus']): Texts =>
  menus.flatMap((menu) => menu.dishes.map((dish): Texts[number] => [dish.title, dish.titleEn]));
const noteTexts = (libraries: readonly Library[]): Texts =>
  libraries.filter((library) => library.id === 'fb-historicum').map((library) => [library.note, library.noteEn]);

/** The two feeds: how a page with one German text looks, and the German and English of it as stored and as answered. */
const FEEDS = [
  {
    source: 'mensa' as const,
    route: '/api/mensa',
    upstreams: (text: string): Upstreams => ({ ...healthyUpstreams(), mensa: mensaPage(text) }),
    stored: (db: Database.Database) => dishTexts([...getAllCanteenMenus(db).values()].flat()),
    answered: (body: unknown) => (body as { canteens: CanteenWithMenus[] }).canteens.flatMap((canteen) => dishTexts(canteen.menus)),
  },
  {
    source: 'libraries' as const,
    route: '/api/libraries',
    upstreams: (text: string): Upstreams => ({ ...healthyUpstreams(), hours: hoursPage(`Montag – Freitag 8 – 21 Uhr (${text})`) }),
    stored: (db: Database.Database) => noteTexts(getAllLibraries(db)),
    answered: (body: unknown) => noteTexts((body as { libraries: Library[] }).libraries),
  },
];

const status = (db: Database.Database, source: string) => getSyncStatuses(db).find((entry) => entry.source === source);

describe.each(FEEDS)('$source and a translation that takes its time', (feed) => {
  it('serves the German while the model works and the English once it answered', async () => {
    const { db, sync, model, app } = setup(feed.upstreams('Linsen'));
    const run = sync.refreshSource(feed.source);
    await settled(() => expect(feed.stored(db)).toEqual([['Linsen', null]]));
    expect(await run).toMatchObject({ ok: true, error: null });
    expect(status(db, feed.source)).toMatchObject({ lastError: null, lastSuccessAt: expect.any(String) });
    const before = await request(app).get(feed.route).expect(200);
    expect(feed.answered(before.body)).toEqual([['Linsen', null]]);

    model.requests[0]?.answer();

    await settled(() => expect(feed.stored(db)).toEqual([['Linsen', 'EN Linsen']]));
    const after = await request(app).get(feed.route).expect(200);
    expect(feed.answered(after.body)).toEqual([['Linsen', 'EN Linsen']]);
    expect(after.headers.etag).not.toBe(before.headers.etag);
  });

  it('keeps the German and the successful run when the translation fails, and asks again at the next run', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { db, sync, model } = setup(feed.upstreams('Linsen'));
    const run = sync.refreshSource(feed.source);
    await settled(() => expect(model.requests).toHaveLength(1));

    model.requests[0]?.fail();

    expect(await run).toMatchObject({ ok: true, error: null });
    await settled(() => expect(logged).toHaveBeenCalledWith(`Translation for ${feed.source} failed:`, expect.any(Error)));
    expect(feed.stored(db)).toEqual([['Linsen', null]]);
    expect(status(db, feed.source)?.lastError).toBeNull();

    // The page is the same, so it is not parsed again; its missing English is asked for all the same
    await sync.refreshSource(feed.source);
    await settled(() => expect(model.requests).toHaveLength(2));
    model.requests[1]?.answer();
    await settled(() => expect(feed.stored(db)).toEqual([['Linsen', 'EN Linsen']]));
  });

  it('stores a newer page while the translation of the older one is pending, and the older answer leaves it alone', async () => {
    const upstreams = feed.upstreams('Linsen');
    const { db, sync, model } = setup(upstreams);
    void sync.refreshSource(feed.source);
    await settled(() => expect(model.requests).toHaveLength(1));

    Object.assign(upstreams, feed.upstreams('Erbsen'));
    void sync.refreshSource(feed.source);
    await settled(() => expect(feed.stored(db)).toEqual([['Erbsen', null]]));
    model.requests[0]?.answer();

    await settled(() => expect(model.requests).toHaveLength(2));
    expect(feed.stored(db)).toEqual([['Erbsen', null]]);
    expect(model.requests[1]?.texts).toEqual(['Erbsen']);
    model.requests[1]?.answer();
    await settled(() => expect(feed.stored(db)).toEqual([['Erbsen', 'EN Erbsen']]));
  });
});

describe('what is asked of the model', () => {
  const [mensa] = FEEDS as [(typeof FEEDS)[number], ...typeof FEEDS];

  it('stores the English the cache holds with the German, without a request for it', async () => {
    const db = open();
    storeCachedTranslations(db, new Map([['Linsen', 'Lentils']]), 'de', 'en', 'llm:test', NOW);
    const { sync, model } = setup({ ...healthyUpstreams(), mensa: mensaPage('Linsen', 'Erbsen') }, db);
    void sync.refreshSource('mensa');
    await settled(() =>
      expect(mensa.stored(db)).toEqual([
        ['Linsen', 'Lentils'],
        ['Erbsen', null],
      ])
    );
    expect(model.requests.map((asked) => asked.texts)).toEqual([['Erbsen']]);
  });

  it('does not send a text a second time while it is on its way, and fills the newer rows that share it', async () => {
    const upstreams = mensa.upstreams('Linsen');
    const { db, sync, model } = setup(upstreams);
    void sync.refreshSource('mensa');
    await settled(() => expect(model.requests).toHaveLength(1));
    upstreams.mensa = mensaPage('Linsen', 'Erbsen');
    void sync.refreshSource('mensa');
    await settled(() => expect(mensa.stored(db)).toHaveLength(2));
    expect(model.requests).toHaveLength(1);

    model.requests[0]?.answer();

    await settled(() => expect(model.requests).toHaveLength(2));
    expect(model.requests[1]?.texts).toEqual(['Erbsen']);
    expect(mensa.stored(db)).toEqual([
      ['Linsen', 'EN Linsen'],
      ['Erbsen', null],
    ]);
  });

  it('translates after a stop during translation, although the page counts as seen', async () => {
    const db = open();
    const upstreams = healthyUpstreams();
    const fetcher = conditionalFetcher(upstreams, '"v1"');
    const stopped = createCachedTranslator(db, heldModel().backend);
    void syncServiceFor(db, upstreams, { fetcher, translator: stopped }).refreshSource('mensa');
    await settled(() => expect(mensa.stored(db)).toEqual([['Linsen', null]]));

    const model = heldModel();
    const restarted = createCachedTranslator(db, model.backend);
    void syncServiceFor(db, upstreams, { fetcher, translator: restarted }).refreshSource('mensa');

    await settled(() => expect(model.requests).toHaveLength(1));
    model.requests[0]?.answer();
    await settled(() => expect(mensa.stored(db)).toEqual([['Linsen', 'EN Linsen']]));
  });
});
