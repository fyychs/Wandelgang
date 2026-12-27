import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import {
  BuildingDetailSchema,
  CampusOverviewResponseSchema,
  HealthResponseSchema,
  LibrariesResponseSchema,
  MensaListResponseSchema,
  RoomfinderBuildingsResponseSchema,
  RoomSearchResponseSchema,
  TimelineResponseSchema,
} from '@wandelgang/shared';
import { createApp } from '../../packages/server/src/app.ts';
import { loadServerConfig } from '../../packages/server/src/config.ts';
import { openDatabase, type RoomfinderSeed } from '../../packages/server/src/db/database.ts';
import type { HttpFetcher } from '../../packages/server/src/fetchers/httpClient.ts';
import { createSyncService } from '../../packages/server/src/fetchers/syncService.ts';
import { createCachedTranslator } from '../../packages/server/src/fetchers/translator.ts';

const TEST_ROOMFINDER_SEED: RoomfinderSeed = {
  streets: [
    { id: 'S0017', name: 'Geschwister-Scholl-Platz' },
    { id: 'S0048', name: 'Oettingenstraße' },
  ],
  buildings: [
    {
      id: 'bt0030',
      buildingCode: 'bw0030',
      streetId: 'S0017',
      title: 'Geschwister-Scholl-Platz 1 (Hauptgebäude)',
      aliases: ['Hauptgebäude', 'Audimax'],
      address: 'Geschwister-Scholl-Platz 1, München',
      lat: 48.15085,
      lng: 11.58025,
    },
    {
      id: 'bt2001',
      buildingCode: 'bw2001',
      streetId: 'S0048',
      title: 'Oettingenstr. 67',
      aliases: ['Informatik'],
      address: 'Oettingenstr. 67, München',
      lat: 48.14991,
      lng: 11.59433,
    },
  ],
  floors: [
    { id: 'g003000', buildingPartId: 'bt0030', level: 'EG', name: 'Erdgeschoss', mapUri: '0000_d_00.pdf' },
    { id: 'g200101', buildingPartId: 'bt2001', level: 'OG 01', name: '1. Obergeschoss', mapUri: '2001_01.pdf' },
  ],
  rooms: [
    { id: '0000-0118_', name: 'M 118', floorId: 'g003000' },
    { id: '0000-0120_', name: 'A M018', floorId: 'g003000' },
    { id: '2001-101_', name: 'L 155', floorId: 'g200101' },
  ],
};

function createStubFetcher(): HttpFetcher {
  const mensaHtml = `
    <div class="c-schedule__item">
      <strong>Montag, 30.11.2026</strong>
      <ul>
        <li class="c-menu-dish-list__item" data-essen-zusatz="" data-essen-allergene="So" data-essen-typ="v" data-essen-fleischlos="2">
          <span class="stwm-artname">Tagesgericht 1</span>
          <p class="c-menu-dish__title">Kichererbsen-Curry</p>
        </li>
        <li class="c-menu-dish-list__item" data-essen-zusatz="" data-essen-allergene="" data-essen-typ="v" data-essen-fleischlos="2">
          <span class="stwm-artname">Tagesgericht 2</span>
          <p class="c-menu-dish__title">Linsensuppe</p>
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

describe('Express REST API integration (:memory: SQLite)', () => {
  const openDbs: Database.Database[] = [];

  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
    vi.restoreAllMocks();
  });

  function setup({ adminToken = 'test-admin-token' }: { adminToken?: string | null } = {}) {
    const db = openDatabase(':memory:', { customRoomfinderSeed: TEST_ROOMFINDER_SEED });
    openDbs.push(db);
    const config = loadServerConfig({
      NODE_ENV: 'test',
      DATABASE_PATH: ':memory:',
      FETCH_ON_STARTUP: 'false',
      REFRESH_INTERVAL_MINUTES: '0',
      ...(adminToken ? { SYNC_ADMIN_TOKEN: adminToken } : {}),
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
    return { app, fetcher };
  }

  it('serves validated /api/health with X-App-Version and security headers', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-app-version']).toMatch(/^\d+\.\d+\.\d+$/);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).toContain("base-uri 'self'");
    expect(res.headers['content-security-policy']).toContain("form-action 'self'");
    expect(res.headers['permissions-policy']).toContain('camera=()');
    expect(res.headers['cache-control']).toBe('no-store');
    const parsed = HealthResponseSchema.parse(res.body);
    expect(parsed.status).toBe('ok');
    expect(parsed.sources).toHaveLength(5);
    expect(parsed.refreshIntervalMinutes).toBe(0);
  });

  it('serves Roomfinder buildings, details, umlaut-aware search, and 400/404 errors', async () => {
    const { app } = setup();

    const listRes = await request(app).get('/api/rooms/buildings');
    expect(listRes.status).toBe(200);
    const list = RoomfinderBuildingsResponseSchema.parse(listRes.body);
    expect(list.totalBuildings).toBe(2);
    expect(list.totalRooms).toBe(3);

    const detailRes = await request(app).get('/api/rooms/buildings/bt0030');
    expect(detailRes.status).toBe(200);
    const detail = BuildingDetailSchema.parse(detailRes.body);
    expect(detail.floors).toHaveLength(1);
    expect(detail.floors[0]?.rooms).toHaveLength(2);

    const searchRes = await request(app).get('/api/rooms/search').query({ q: 'Hauptgebaeude' });
    expect(searchRes.status).toBe(200);
    const search = RoomSearchResponseSchema.parse(searchRes.body);
    expect(search.buildings[0]?.id).toBe('bt0030');

    const roomSearchRes = await request(app).get('/api/rooms/search').query({ q: 'M 118' });
    expect(roomSearchRes.status).toBe(200);
    expect(RoomSearchResponseSchema.parse(roomSearchRes.body).rooms[0]?.name).toBe('M 118');

    const wildcardRes = await request(app).get('/api/rooms/search').query({ q: '%' });
    expect(wildcardRes.status).toBe(200);
    const wildcard = RoomSearchResponseSchema.parse(wildcardRes.body);
    expect(wildcard.rooms).toHaveLength(0);
    expect(wildcard.buildings).toHaveLength(0);

    expect((await request(app).get('/api/rooms/search')).status).toBe(400);
    expect((await request(app).get('/api/rooms/buildings/does-not-exist')).status).toBe(404);
  });

  it('refreshes all upstream feeds into SQLite, translates Mensa categories via cache, and respects 304 ETag on retry', async () => {
    const { app } = setup();

    const syncRes = await request(app).post('/api/sync/refresh').set('Authorization', 'Bearer test-admin-token').send({});
    expect(syncRes.status).toBe(200);
    expect(syncRes.body.results.mensa.ok).toBe(true);
    expect(syncRes.body.results.libraries.ok).toBe(true);
    expect(syncRes.body.results.cinema.ok).toBe(true);
    expect(syncRes.body.results.sports.ok).toBe(true);
    expect(syncRes.body.results.news.ok).toBe(true);

    const mensaRes = await request(app).get('/api/mensa');
    expect(mensaRes.status).toBe(200);
    const mensa = MensaListResponseSchema.parse(mensaRes.body);
    const leopold = mensa.canteens.find((c) => c.id === 'mensa-leopoldstr');
    expect(leopold?.menus[0]?.dishes[0]?.title).toBe('Kichererbsen-Curry');
    expect(leopold?.menus[0]?.dishes[0]?.categoryEn).toBe('Daily dish 1');
    // The Mensa count in health is the number of dishes held, two per canteen here (0.1.21 reported canteens after a 304)
    const dishCount = mensa.canteens.reduce((sum, c) => sum + c.menus.reduce((n, m) => n + m.dishes.length, 0), 0);
    expect(dishCount).toBe(2 * mensa.canteens.filter((c) => c.menus.length > 0).length);
    expect(syncRes.body.results.mensa.itemCount).toBe(dishCount);

    const oneMensa = await request(app).get('/api/mensa/mensa-leopoldstr');
    expect(oneMensa.status).toBe(200);
    expect((await request(app).get('/api/mensa/nonexistent')).status).toBe(404);

    const libsRes = await request(app).get('/api/libraries');
    expect(libsRes.status).toBe(200);
    expect(LibrariesResponseSchema.parse(libsRes.body).libraries.length).toBeGreaterThan(0);

    const timelineRes = await request(app).get('/api/timeline');
    expect(timelineRes.status).toBe(200);
    expect(TimelineResponseSchema.parse(timelineRes.body).semesters.length).toBeGreaterThan(0);

    const campusRes = await request(app).get('/api/campus');
    expect(campusRes.status).toBe(200);
    const campus = CampusOverviewResponseSchema.parse(campusRes.body);
    expect(campus.screenings).toHaveLength(2);
    expect(campus.sports).toHaveLength(1);
    expect(campus.news).toHaveLength(1);

    // Second refresh hits ETag 304 Not Modified cleanly without losing data
    const secondSync = await request(app)
      .post('/api/sync/refresh')
      .set('Authorization', 'Bearer test-admin-token')
      .send({ source: 'mensa' });
    expect(secondSync.status).toBe(200);
    expect(secondSync.body.ok).toBe(true);
    expect(secondSync.body.itemCount).toBe(dishCount);
    const health = await request(app).get('/api/health');
    expect(health.body.sources.find((s: { source: string }) => s.source === 'mensa')?.itemCount).toBe(dishCount);

    // Unknown API routes return clean JSON 404
    expect((await request(app).get('/api/unknown')).status).toBe(404);
  });

  it('keeps sync refresh behind a configured admin bearer token and hides it when no token is set', async () => {
    const { app } = setup();
    expect((await request(app).post('/api/sync/refresh').send({})).status).toBe(401);
    expect((await request(app).post('/api/sync/refresh').set('Authorization', 'Bearer wrong-token').send({})).status).toBe(401);

    const authorized = await request(app)
      .post('/api/sync/refresh')
      .set('Authorization', 'Bearer test-admin-token')
      .send({ source: 'mensa' });
    expect(authorized.status).toBe(200);

    const { app: hiddenApp } = setup({ adminToken: null });
    expect((await request(hiddenApp).post('/api/sync/refresh').send({})).status).toBe(404);
  });

  /** The refresh as deployed: behind one proxy, which names the client in X-Forwarded-For, with its limit switched on. */
  function refreshApp() {
    const db = openDatabase(':memory:', { seedRoomfinderData: false });
    openDbs.push(db);
    const config = loadServerConfig({ NODE_ENV: 'development', TRUST_PROXY: '1', SYNC_ADMIN_TOKEN: 'test-admin-token' });
    const syncService = createSyncService({
      db,
      fetcher: createStubFetcher(),
      translator: createCachedTranslator(db, null),
      refreshIntervalMinutes: 0,
      fetchOnStartup: false,
    });
    const app = createApp({ db, config, syncService });
    return (client: string, token?: string) => {
      const attempt = request(app).post('/api/sync/refresh').set('X-Forwarded-For', client);
      return (token ? attempt.set('Authorization', `Bearer ${token}`) : attempt).send({ source: 'mensa' });
    };
  }

  it('does not let a stranger without the token block the operator', async () => {
    const refresh = refreshApp();
    for (let i = 0; i < 4; i += 1) expect((await refresh('203.0.113.66', 'guess')).status).toBe(401);
    expect((await refresh('203.0.113.66', 'guess')).status).toBe(429);
    expect((await refresh('198.51.100.7', 'test-admin-token')).status).toBe(200);
  });

  it('refuses an address that guessed four times, also when its next guess is right', async () => {
    const refresh = refreshApp();
    for (let i = 0; i < 4; i += 1) await refresh('203.0.113.66', 'guess');
    expect((await refresh('203.0.113.66', 'test-admin-token')).status).toBe(429);
  });

  it('takes sixty wrong tokens a minute in total, whatever addresses they come from', async () => {
    const refresh = refreshApp();
    for (let address = 1; address <= 15; address += 1) {
      for (let i = 0; i < 4; i += 1) expect((await refresh(`203.0.113.${address}`, 'guess')).status).toBe(401);
    }
    expect((await refresh('203.0.113.200', 'guess')).status).toBe(429);
  });

  it('never counts the operator’s own refreshes against the limit', async () => {
    const refresh = refreshApp();
    for (let i = 0; i < 6; i += 1) expect((await refresh('198.51.100.7', 'test-admin-token')).status).toBe(200);
  });

  it('leaves one line in the log for a request that fails, without its query, headers or body', async () => {
    const { app } = setup();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    openDbs.at(-1)?.close();

    const res = await request(app).get('/api/health?probe=private-query').set('Authorization', 'Bearer private-token');

    expect(res.status).toBe(500);
    expect(logged.mock.calls).toEqual([['Request failed: GET /api/health — TypeError: The database connection is not open']]);
  });

  it('logs nothing for a request the client got wrong', async () => {
    const { app } = setup();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    await request(app).post('/api/sync/refresh').set('Content-Type', 'application/json').send('{bad json').expect(400);

    expect(logged).not.toHaveBeenCalled();
  });

  it('returns a generic message for malformed JSON bodies instead of echoing the parser detail', async () => {
    const { app } = setup();
    const res = await request(app)
      .post('/api/sync/refresh')
      .set('Authorization', 'Bearer test-admin-token')
      .set('Content-Type', 'application/json')
      .send('{bad json');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid JSON body');
  });
});
