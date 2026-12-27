import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import type { DailyMenu, Library, NewsArticle, SportCourse } from '@wandelgang/shared';
import { createApp } from '../../packages/server/src/app.ts';
import { createCatalogStore } from '../../packages/server/src/catalog/catalogLoader.ts';
import { loadServerConfig } from '../../packages/server/src/config.ts';
import { saveCanteenMenus, saveLibraries, saveNewsArticles, saveSportCourses } from '../../packages/server/src/db/cacheRepo.ts';
import { openDatabase } from '../../packages/server/src/db/database.ts';
import { storeCachedTranslations } from '../../packages/server/src/db/translationCacheRepo.ts';
import type { HttpFetcher } from '../../packages/server/src/fetchers/httpClient.ts';
import { createSyncService } from '../../packages/server/src/fetchers/syncService.ts';
import { createCachedTranslator, createConfiguredTranslationBackend } from '../../packages/server/src/fetchers/translator.ts';

const NOW = '2026-12-19T08:00:00.000Z';
const MENU_DATE = '2099-01-05';
const tier = { basePrice: 3.5, pricePerUnit: 0, unit: null };

const MENUS: DailyMenu[] = [
  {
    date: MENU_DATE,
    dishes: [
      {
        id: 'dish-1',
        title: 'Kichererbsen-Curry',
        titleEn: 'Chickpea curry',
        category: 'Tagesgericht 1',
        categoryEn: 'Daily dish 1',
        labels: [],
        allergens: [],
        additives: [],
        prices: { students: tier, staff: tier, guests: tier },
      },
    ],
    closed: null,
  },
  { date: '2099-01-06', dishes: [], closed: { reason: 'Feiertag', reasonEn: 'Holiday' } },
];

const COURSES: SportCourse[] = [
  {
    id: 'course-1',
    title: 'Klettern',
    titleEn: 'Climbing',
    slug: 'klettern',
    category: null,
    location: null,
    availableSpots: 3,
    summary: 'Für Anfänger',
    summaryEn: 'For beginners',
    isAvailable: true,
    url: 'https://kurse.zhs-muenchen.de/de/muenchen/klettern',
  },
];

const NEWS: NewsArticle[] = [
  {
    id: 'news-1',
    title: 'Neue Bibliothek eröffnet',
    titleEn: 'New library opens',
    teaser: 'Mehr Plätze zum Lernen.',
    teaserEn: 'More places to study.',
    publishedAt: '2026-12-18',
    url: 'https://www.lmu.de/de/newsroom/neue-bibliothek',
    imageUrl: null,
  },
];

/** What a model and the glossary wrote while the setting was on. */
function storeTranslations(db: Database.Database): void {
  storeCachedTranslations(
    db,
    new Map([
      ['Kichererbsen-Curry', 'Chickpea curry'],
      ['Feiertag', 'Holiday'],
      ['Klettern', 'Climbing'],
      ['Für Anfänger', 'For beginners'],
      ['Neue Bibliothek eröffnet', 'New library opens'],
      ['Mehr Plätze zum Lernen.', 'More places to study.'],
      ['Heute ab 14 Uhr geschlossen', 'Closed from 2 pm today'],
    ]),
    'de',
    'en',
    'llm:test-model',
    NOW
  );
  storeCachedTranslations(db, new Map([['Tagesgericht 1', 'Daily dish 1']]), 'de', 'en', 'glossary', NOW);
}

describe('MACHINE_TRANSLATION (S54)', () => {
  const openDbs: Database.Database[] = [];
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  function setup(machineTranslation: 'on' | 'off') {
    const db = openDatabase(':memory:');
    openDbs.push(db);
    const config = loadServerConfig({
      NODE_ENV: 'test',
      DATABASE_PATH: ':memory:',
      FETCH_ON_STARTUP: 'false',
      REFRESH_INTERVAL_MINUTES: '0',
      MACHINE_TRANSLATION: machineTranslation,
      LLM_API_KEY: 'test-key',
    });
    const catalog = createCatalogStore().get();
    const canteenId = catalog.canteens[0]!.id;
    const [catalogLibrary, liveLibrary] = catalog.libraries as Library[];
    storeTranslations(db);
    saveCanteenMenus(db, canteenId, MENUS, NOW);
    saveSportCourses(db, COURSES, NOW);
    saveNewsArticles(db, NEWS, NOW);
    // One library keeps the catalog's own English note; the other carries a live note a model translated
    saveLibraries(db, [catalogLibrary!, { ...liveLibrary!, note: 'Heute ab 14 Uhr geschlossen', noteEn: 'Closed from 2 pm today' }], NOW);
    const syncService = createSyncService({
      db,
      fetcher: {} as HttpFetcher,
      translator: createCachedTranslator(db, null),
      refreshIntervalMinutes: 0,
      fetchOnStartup: false,
    });
    const app = createApp({ db, config, syncService });
    return { app, canteenId, catalogLibrary: catalogLibrary!, liveLibrary: liveLibrary! };
  }

  it('reads the setting once: on by default, off in any case, anything else refused', () => {
    expect(loadServerConfig({ NODE_ENV: 'test' }).machineTranslation).toBe(true);
    expect(loadServerConfig({ NODE_ENV: 'test', MACHINE_TRANSLATION: 'on' }).machineTranslation).toBe(true);
    expect(loadServerConfig({ NODE_ENV: 'test', MACHINE_TRANSLATION: 'off' }).machineTranslation).toBe(false);
    expect(loadServerConfig({ NODE_ENV: 'test', MACHINE_TRANSLATION: ' OFF ' }).machineTranslation).toBe(false);
    expect(() => loadServerConfig({ NODE_ENV: 'test', MACHINE_TRANSLATION: 'false' })).toThrow();
  });

  it('builds no model backend when off, even with a key, so a sync sends nothing to a model', async () => {
    const fetcher = { getText: vi.fn(), getTextConditional: vi.fn(), postJson: vi.fn(), postText: vi.fn(), getJson: vi.fn() };
    const base = { llmApiKey: 'test-key', llmApiBaseUrl: 'https://llm.example.org/v1', llmModel: 'test-model', llmBatchSize: 10 };

    expect(createConfiguredTranslationBackend({ ...base, machineTranslation: true }, fetcher as HttpFetcher)?.name).toBe('llm:test-model');
    expect(createConfiguredTranslationBackend({ ...base, machineTranslation: true, llmApiKey: null }, fetcher as HttpFetcher)).toBeNull();
    const off = createConfiguredTranslationBackend({ ...base, machineTranslation: false }, fetcher as HttpFetcher);
    expect(off).toBeNull();

    const db = openDatabase(':memory:');
    openDbs.push(db);
    const translated = await createCachedTranslator(db, off).translateDeToEn(['Ein ganz neuer Satz'], NOW);
    expect(translated.size).toBe(0);
    expect(Object.values(fetcher).every((fn) => fn.mock.calls.length === 0)).toBe(true);
  });

  it('on: the answers carry the English as stored', async () => {
    const { app, canteenId, liveLibrary } = setup('on');
    const mensa = await request(app).get('/api/mensa').expect(200);
    const menus = mensa.body.canteens.find((c: { id: string }) => c.id === canteenId).menus;
    expect([menus[0].dishes[0].titleEn, menus[0].dishes[0].categoryEn]).toEqual(['Chickpea curry', 'Daily dish 1']);
    expect(menus[1].closed).toEqual({ reason: 'Feiertag', reasonEn: 'Holiday' });

    const campus = await request(app).get('/api/campus').expect(200);
    expect([campus.body.sports[0].titleEn, campus.body.sports[0].summaryEn]).toEqual(['Climbing', 'For beginners']);
    expect([campus.body.news[0].titleEn, campus.body.news[0].teaserEn]).toEqual(['New library opens', 'More places to study.']);

    const libraries = await request(app).get('/api/libraries').expect(200);
    expect(libraries.body.libraries.find((l: Library) => l.id === liveLibrary.id).noteEn).toBe('Closed from 2 pm today');

    const health = await request(app).get('/api/health').expect(200);
    expect(health.body.translationCache.configuredModel).toBe('meta-llama-3.1-8b-instruct');
  });

  it('off: every English text a model wrote is gone; the glossary and the catalog stay', async () => {
    const { app, canteenId, catalogLibrary, liveLibrary } = setup('off');
    const mensa = await request(app).get('/api/mensa').expect(200);
    const menus = mensa.body.canteens.find((c: { id: string }) => c.id === canteenId).menus;
    const dish = menus[0].dishes[0];
    expect([dish.title, dish.titleEn, dish.categoryEn]).toEqual(['Kichererbsen-Curry', null, 'Daily dish 1']);
    expect(menus[1].closed).toEqual({ reason: 'Feiertag', reasonEn: null });

    const single = await request(app).get(`/api/mensa/${canteenId}`).expect(200);
    expect(single.body.menus[0].dishes[0].titleEn).toBeNull();

    const upcoming = await request(app).get('/api/mensa/dishes/upcoming').query({ q: 'Kichererbsen' }).expect(200);
    expect(upcoming.body.occurrences.length).toBeGreaterThan(0);
    expect(upcoming.body.occurrences.every((o: { titleEn: string | null }) => o.titleEn === null)).toBe(true);

    const campus = await request(app).get('/api/campus').expect(200);
    expect([campus.body.sports[0].titleEn, campus.body.sports[0].summaryEn]).toEqual([null, null]);
    expect([campus.body.news[0].titleEn, campus.body.news[0].teaserEn]).toEqual([null, null]);
    expect(campus.body.news[0].title).toBe('Neue Bibliothek eröffnet');

    const libraries = await request(app).get('/api/libraries').expect(200);
    const byId = new Map(libraries.body.libraries.map((l: Library) => [l.id, l]));
    expect((byId.get(liveLibrary.id) as Library).noteEn).toBeNull();
    expect((byId.get(catalogLibrary.id) as Library).noteEn).toBe(catalogLibrary.noteEn);

    const health = await request(app).get('/api/health').expect(200);
    expect(health.body.translationCache.configuredModel).toBeNull();
  });
});
