import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import { DishUpcomingResponseSchema, HealthResponseSchema, type DailyMenu, type Dish } from '@wandelgang/shared';
import { createApp } from '../../packages/server/src/app.ts';
import { loadServerConfig } from '../../packages/server/src/config.ts';
import { saveCanteenMenus } from '../../packages/server/src/db/cacheRepo.ts';
import { openDatabase } from '../../packages/server/src/db/database.ts';
import type { HttpFetcher } from '../../packages/server/src/fetchers/httpClient.ts';
import { createSyncService } from '../../packages/server/src/fetchers/syncService.ts';
import { createCachedTranslator } from '../../packages/server/src/fetchers/translator.ts';

/** Frozen clock: Berlin "today" inside the router is 2026-11-30 for every seeded and asserted date. */
const FIXED_NOW = new Date('2026-11-30T12:00:00Z');

const EXPECTED_CATALOG_COUNTS = {
  canteens: 32,
  libraries: 23,
  links: 16,
  benefits: 14,
  clubs: 19,
  semesters: 5,
  roomfinderAliases: 76,
} as const;

const CURRY_WEEK = [
  'Linsen-Curry',
  'Gemüse-Curry',
  'Kürbis-Curry',
  'Kokos-Curry',
  'Erdnuss-Curry',
  'Süßlupinen-Curry',
  'Curry-Reis-Pfanne',
];

function makeDish(id: string, title: string, titleEn: string | null = null): Dish {
  const priceTier = { basePrice: 1.55, pricePerUnit: 0, unit: null };
  return {
    id,
    title,
    titleEn,
    category: 'Tagesgericht 1',
    categoryEn: null,
    labels: [],
    allergens: [],
    additives: [],
    prices: { students: priceTier, staff: priceTier, guests: priceTier },
  };
}

/** Seeds the mensa_menus cache: 11 "curry" matches from today (2026-11-30) onward plus one past-only match. */
function seedUpcomingCurryDishes(db: Database.Database): void {
  const leopoldMenus: DailyMenu[] = [
    { date: '2026-11-29', dishes: [makeDish('past-curry', 'Kichererbsen-Curry (Vortag)')], closed: null },
    {
      date: '2026-11-30',
      dishes: [makeDish('today-curry', 'Kichererbsen-Curry mit Reis'), makeDish('today-currywurst', 'Currywurst mit Pommes')],
      closed: null,
    },
    { date: '2026-12-02', dishes: CURRY_WEEK.map((title, index) => makeDish(`week-curry-${index}`, title)), closed: null },
  ];
  const lothMenus: DailyMenu[] = [
    { date: '2026-11-30', dishes: [makeDish('loth-today', 'Süßkartoffel-Curry')], closed: null },
    {
      date: '2026-12-03',
      dishes: [makeDish('loth-english', 'Kichererbsen-Curry mit Basmatireis', 'Chickpea curry with basmati rice')],
      closed: null,
    },
  ];
  saveCanteenMenus(db, 'mensa-leopoldstr', leopoldMenus, '2026-11-29T06:00:00.000Z');
  saveCanteenMenus(db, 'mensa-lothstr', lothMenus, '2026-11-29T06:00:00.000Z');
}

function createStubFetcher(): HttpFetcher {
  const mensaHtml = `
    <div class="c-schedule__item">
      <strong>Montag, 30.11.2026</strong>
      <ul>
        <li class="c-menu-dish-list__item" data-essen-zusatz="" data-essen-allergene="So" data-essen-typ="v" data-essen-fleischlos="2">
          <span class="stwm-artname">Tagesgericht 1</span>
          <p class="c-menu-dish__title">Kichererbsen-Curry</p>
        </li>
      </ul>
    </div>`;
  const ubHtml = `<table><tr><td>Fachbibliothek Historicum</td><td>Montag – Freitag 8 – 22 Uhr</td></tr></table>`;
  const ukinoHtml = `<div id="primary"><ul><li>02.12.26: Scanners (R: David Cronenberg, 1981)</li></ul></div>`;
  // One page serves as the TU-Film homepage (its navigation links the program) and as the program table
  const tuHtml = `<nav><a href="/program/ws2026/">Programm</a></nav>
    <table><tr><td class="place">MUC</td><td class="date">04. 12. &#39;26</td><td class="title"><a href="/program/ws2026/1513/">Dune</a> <i>(OV)</i></td></tr></table>`;
  const zhsHtml = `<script>window.UniNow = { MEILISEARCH_API_KEY: "testkey" };</script>`;

  return {
    getText: vi.fn(async (url: string) => {
      if (url.includes('u-kino')) return { ok: true as const, data: ukinoHtml };
      if (url.includes('tu-film')) return { ok: true as const, data: tuHtml };
      // HM Kino answers with an empty program: a site that is down would fail the cinema run
      if (url.includes('unifilm')) return { ok: true as const, data: '<main></main>' };
      if (url.includes('zhs-muenchen')) return { ok: true as const, data: zhsHtml };
      return { ok: false as const, error: `Unexpected GET ${url}` };
    }),
    getTextConditional: vi.fn(async (url: string, options) => {
      if (options?.etag === '"v1"') return { ok: true as const, status: 'not_modified' as const };
      if (url.includes('speiseplan')) {
        return { ok: true as const, status: 'ok' as const, data: mensaHtml, etag: '"v1"', lastModified: null };
      }
      if (url.includes('ub.lmu.de')) {
        return { ok: true as const, status: 'ok' as const, data: ubHtml, etag: '"v1"', lastModified: null };
      }
      return { ok: false as const, error: `Unexpected conditional GET ${url}` };
    }),
    getJson: vi.fn(async (url: string) => {
      if (url.includes('30lmu.release.content')) {
        return {
          ok: true as const,
          data: {
            _embedded: {
              'rh:doc': [
                {
                  identifier: 'n1',
                  fsType: 'Dataset',
                  schema: 'Newsroom',
                  route: '/de/newsroom/n1.html',
                  formData: {
                    tt_title: { value: 'LMU Wintersemester gestartet' },
                    tt_date: { value: '2026-11-30T08:00:00Z' },
                    tt_teaser_text: { value: 'Willkommen zurück.' },
                  },
                },
              ],
            },
          },
        };
      }
      return { ok: true as const, data: {} };
    }),
    postJson: vi.fn(async () => ({
      ok: true as const,
      data: { results: [{ hits: [{ id: 's1', type: 'course-offer', title: 'Bouldern', slug: 'bouldern', bookable: true }] }] },
    })),
    postText: vi.fn(async () => ({ ok: false as const, error: 'unused' })),
  };
}

describe('Catalog-backed REST API (:memory: SQLite, frozen clock)', () => {
  const openDbs: Database.Database[] = [];

  beforeEach(() => {
    vi.useFakeTimers({ now: FIXED_NOW, toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  function setup() {
    const db = openDatabase(':memory:', { seedRoomfinderData: false });
    openDbs.push(db);
    const config = loadServerConfig({
      NODE_ENV: 'test',
      DATABASE_PATH: ':memory:',
      FETCH_ON_STARTUP: 'false',
      REFRESH_INTERVAL_MINUTES: '0',
      SYNC_ADMIN_TOKEN: 'test-admin-token',
    });
    const fetcher = createStubFetcher();
    const translator = createCachedTranslator(db, null);
    const syncService = createSyncService({
      db,
      fetcher,
      translator,
      refreshIntervalMinutes: 0,
      fetchOnStartup: false,
    });
    const app = createApp({ db, config, syncService });
    return { app, db };
  }

  it('serves /api/health with the bundled catalog status', async () => {
    const { app } = setup();

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    const parsed = HealthResponseSchema.parse(res.body);
    expect(parsed.status).toBe('ok');
    expect(parsed.catalog).toEqual({ overrideActive: false, overriddenFiles: [], counts: EXPECTED_CATALOG_COUNTS });
  });

  it('serves only future Mensa dish occurrences, ordered by date then canteen', async () => {
    const { app, db } = setup();
    seedUpcomingCurryDishes(db);

    const res = await request(app).get('/api/mensa/dishes/upcoming').query({ q: 'curry' });

    expect(res.status).toBe(200);
    const parsed = DishUpcomingResponseSchema.parse(res.body);
    expect(parsed.query).toBe('curry');
    expect(parsed.occurrences).toHaveLength(8);
    expect(parsed.occurrences.map((o) => o.date)).toEqual([
      '2026-12-02',
      '2026-12-02',
      '2026-12-02',
      '2026-12-02',
      '2026-12-02',
      '2026-12-02',
      '2026-12-02',
      '2026-12-03',
    ]);
    expect(parsed.occurrences.every((o) => o.date > '2026-11-30')).toBe(true);
    expect(parsed.occurrences[0]).toMatchObject({
      canteenId: 'mensa-leopoldstr',
      canteenName: 'Mensa Leopoldstraße',
      title: 'Linsen-Curry',
      prices: { students: { basePrice: 1.55, pricePerUnit: 0, unit: null } },
    });
    expect(parsed.occurrences[2]).toMatchObject({
      canteenId: 'mensa-leopoldstr',
      title: 'Kürbis-Curry',
    });
    expect(parsed.occurrences[7]).toMatchObject({
      canteenId: 'mensa-lothstr',
      title: 'Kichererbsen-Curry mit Basmatireis',
      titleEn: 'Chickpea curry with basmati rice',
    });
  });

  it('respects the limit parameter and cuts matches in date order', async () => {
    const { app, db } = setup();
    seedUpcomingCurryDishes(db);

    const res = await request(app).get('/api/mensa/dishes/upcoming').query({ q: 'curry', limit: 5 });

    expect(res.status).toBe(200);
    const parsed = DishUpcomingResponseSchema.parse(res.body);
    expect(parsed.occurrences).toHaveLength(5);
    expect(parsed.occurrences.map((o) => o.title)).toEqual([
      'Linsen-Curry',
      'Gemüse-Curry',
      'Kürbis-Curry',
      'Kokos-Curry',
      'Erdnuss-Curry',
    ]);
  });

  it('matches umlaut-insensitive queries and English translated titles', async () => {
    const { app, db } = setup();
    seedUpcomingCurryDishes(db);

    const germanized = await request(app).get('/api/mensa/dishes/upcoming').query({ q: 'kuerbis' });
    expect(germanized.status).toBe(200);
    const sweet = DishUpcomingResponseSchema.parse(germanized.body);
    expect(sweet.occurrences).toHaveLength(1);
    expect(sweet.occurrences[0]).toMatchObject({ title: 'Kürbis-Curry', date: '2026-12-02' });

    const english = await request(app).get('/api/mensa/dishes/upcoming').query({ q: 'chickpea' });
    expect(english.status).toBe(200);
    expect(DishUpcomingResponseSchema.parse(english.body).occurrences).toHaveLength(1);
  });

  it('returns 400 for a missing or blank query and 200 with an empty list for unknown dishes', async () => {
    const { app, db } = setup();
    seedUpcomingCurryDishes(db);

    const missingQ = await request(app).get('/api/mensa/dishes/upcoming');
    expect(missingQ.status).toBe(400);
    expect(missingQ.body.error).toContain('q');

    expect((await request(app).get('/api/mensa/dishes/upcoming').query({ q: '   ' })).status).toBe(400);
    expect((await request(app).get('/api/mensa/dishes/upcoming').query({ q: 'curry', limit: 0 })).status).toBe(400);

    const unknown = await request(app).get('/api/mensa/dishes/upcoming').query({ q: 'quarkkeulchen-selten' });
    expect(unknown.status).toBe(200);
    expect(unknown.body).toEqual({ query: 'quarkkeulchen-selten', occurrences: [] });
  });

  it('refreshes all sources and reloads the bundled catalog', async () => {
    const { app } = setup();

    // NODE_ENV=test makes createApp pass enableRefreshRateLimit: false, so the 4-per-minute limiter is off here.
    const res = await request(app)
      .post('/api/sync/refresh')
      .set('Authorization', 'Bearer test-admin-token')
      .set('Content-Type', 'application/json')
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.results.mensa.ok).toBe(true);
    expect(res.body.results.libraries.ok).toBe(true);
    expect(res.body.results.cinema.ok).toBe(true);
    expect(res.body.results.sports.ok).toBe(true);
    expect(res.body.results.news.ok).toBe(true);
    expect(res.body.catalogReload).toEqual({
      ok: true,
      status: expect.objectContaining({ overrideActive: false, overriddenFiles: [] }),
    });

    // The reload reconciled the 23 curated catalog libraries into SQLite.
    const libs = await request(app).get('/api/libraries');
    expect(libs.status).toBe(200);
    expect(libs.body.libraries).toHaveLength(23);
  });
});
