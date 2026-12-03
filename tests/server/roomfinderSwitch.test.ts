/**
 * The room search kill switch (ROOMFINDER_ENABLED, S40): on by default; off, the room API answers like any unknown API
 * route, /rooms is an unknown page (404, noindex, home metadata), the sitemap leaves it out, and every page carries the
 * tag the web app reads to hide the Roomfinder entry, the Home room search and the schedule's room links.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import { createApp } from '../../packages/server/src/app.ts';
import { loadServerConfig } from '../../packages/server/src/config.ts';
import { openDatabase } from '../../packages/server/src/db/database.ts';
import type { HttpFetcher } from '../../packages/server/src/fetchers/httpClient.ts';
import { createSyncService } from '../../packages/server/src/fetchers/syncService.ts';
import { createCachedTranslator } from '../../packages/server/src/fetchers/translator.ts';
import { ROOMFINDER_OFF_META } from '../../packages/server/src/seo/meta.ts';

const IMPRINT_ENV = {
  IMPRINT_NAME: 'Test Operator',
  IMPRINT_STREET: 'Teststraße 1',
  IMPRINT_CITY: '80539 München',
  IMPRINT_EMAIL: 'imprint@example.org',
};
const ROOMFINDER_SEED = {
  streets: [{ id: 'S0001', name: 'Geschwister-Scholl-Pl.' }],
  buildings: [
    {
      id: 'bt0000',
      buildingCode: 'bw0000',
      streetId: 'S0001',
      title: 'Hauptgebäude',
      aliases: [],
      address: 'München',
      lat: 48.15,
      lng: 11.58,
    },
  ],
  floors: [{ id: 'g000000', buildingPartId: 'bt0000', level: 'EG', name: 'Erdgeschoss', mapUri: '0000_d_00.pdf' }],
  rooms: [{ id: 'room-1', name: 'A 014', floorId: 'g000000' }],
};

describe('Roomfinder switch', () => {
  const openDbs: Database.Database[] = [];
  const tempDirs: string[] = [];

  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function createSwitchApp(env: Record<string, string> = {}) {
    const db = openDatabase(':memory:', { customRoomfinderSeed: ROOMFINDER_SEED });
    openDbs.push(db);
    const offline = () => Promise.resolve({ ok: false as const, error: 'offline' });
    const fetcher: HttpFetcher = { getText: offline, getTextConditional: offline, getJson: offline, postJson: offline, postText: offline };
    const syncService = createSyncService({
      db,
      fetcher,
      translator: createCachedTranslator(db, null),
      refreshIntervalMinutes: 0,
      fetchOnStartup: false,
    });
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-rooms-switch-'));
    tempDirs.push(dist);
    fs.copyFileSync(path.resolve(import.meta.dirname, '../../packages/web/index.html'), path.join(dist, 'index.html'));
    const config = loadServerConfig({
      NODE_ENV: 'test',
      DATABASE_PATH: ':memory:',
      FETCH_ON_STARTUP: 'false',
      WEB_DIST_DIR: dist,
      PUBLIC_URL: 'https://campus.example.org',
      ...IMPRINT_ENV,
      ...env,
    });
    return { app: createApp({ db, config, syncService }), config };
  }

  it('keeps the room search on by default and serves it in full', async () => {
    const { app, config } = createSwitchApp();
    expect(config.roomfinderEnabled).toBe(true);

    expect((await request(app).get('/api/rooms/search?q=A 014')).body.rooms).toHaveLength(1);
    const page = await request(app).get('/rooms');
    expect(page.status).toBe(200);
    expect(page.text).not.toContain(ROOMFINDER_OFF_META);
    expect((await request(app).get('/sitemap.xml')).text).toContain('<loc>https://campus.example.org/rooms</loc>');
  });

  it('removes the room API, the /rooms page and its sitemap entry, and tells the web app, when switched off', async () => {
    const { app, config } = createSwitchApp({ ROOMFINDER_ENABLED: 'false' });
    expect(config.roomfinderEnabled).toBe(false);

    for (const url of ['/api/rooms/search?q=A 014', '/api/rooms/buildings', '/api/rooms/buildings/bt0000']) {
      const res = await request(app).get(url);
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: 'API route not found' });
    }

    const page = await request(app).get('/rooms?q=A%20014');
    expect(page.status).toBe(404);
    expect(page.headers['x-robots-tag']).toBe('noindex');
    expect(page.text).toContain('<title>Wandelgang — Campus-App für die LMU München</title>');
    expect(page.text).not.toContain('Raumfinder &amp; Campus-Karte');
    expect(page.text).not.toContain('rel="canonical"');

    const home = await request(app).get('/');
    expect(home.status).toBe(200);
    expect(home.text).toContain(ROOMFINDER_OFF_META);
    expect((await request(app).get('/mensa')).text).toContain(ROOMFINDER_OFF_META);

    const sitemap = (await request(app).get('/sitemap.xml')).text;
    expect(sitemap).not.toContain('/rooms');
    expect(sitemap).toContain('<loc>https://campus.example.org/mensa</loc>');
  });
});
