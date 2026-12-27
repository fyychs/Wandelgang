/**
 * The large answers the server prepares once instead of encoding them per request: the built assets and the big /api
 * answers. What a client gets (encodings, headers, revalidation) and that an answer changes as soon as its data does.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import Database from 'better-sqlite3';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../packages/server/src/app.ts';
import { createCatalogStore, resolveBundledCatalogDir } from '../../packages/server/src/catalog/catalogLoader.ts';
import { loadServerConfig } from '../../packages/server/src/config.ts';
import { openDatabase } from '../../packages/server/src/db/database.ts';
import { fetchRaw, listen, writeWebBuild, type LocalServer } from './localServer.ts';

const BUNDLE = 'export const answer = 42;\n'.repeat(19_000);
const BROWSER = { 'Accept-Encoding': 'gzip, deflate, br' };
const PLAIN = { 'Accept-Encoding': 'identity' };
const CANTEEN = 'mensa-leopoldstr';

const dist = writeWebBuild({ 'index.html': '<!doctype html><title>Wandelgang</title>', 'assets/index-abc.js': BUNDLE });
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-answers-'));

function menu(title: string) {
  const price = { basePrice: 1, pricePerUnit: 0.8, unit: '100g' };
  const dish = (i: number) => ({
    id: `d${i}`,
    title: `${title} ${i}`,
    titleEn: null,
    category: 'Tagesgericht 1',
    categoryEn: 'Daily dish 1',
    labels: ['vegan'],
    allergens: ['soy'],
    prices: { students: price, staff: price, guests: price },
  });
  return JSON.stringify(Array.from({ length: 12 }, (_, i) => dish(i)));
}

const writeMenu = (db: Database.Database, date: string, title: string) =>
  db
    .prepare('INSERT OR REPLACE INTO mensa_menus (canteen_id, menu_date, dishes_json, updated_at) VALUES (?, ?, ?, ?)')
    .run(CANTEEN, date, menu(title), 'x');

describe('prepared answers', () => {
  const databaseFile = path.join(work, 'answers.db');
  let db: Database.Database;
  let server: LocalServer;
  let overrideDir: string;

  beforeEach(async () => {
    fs.rmSync(databaseFile, { force: true });
    overrideDir = fs.mkdtempSync(path.join(work, 'catalog-'));
    fs.copyFileSync(path.join(resolveBundledCatalogDir()!, 'canteens.json'), path.join(overrideDir, 'canteens.json'));
    const catalogStore = createCatalogStore({ overrideDir });
    db = openDatabase(databaseFile, { seedRoomfinderData: false });
    writeMenu(db, '2099-01-01', 'Linsensuppe');
    const config = loadServerConfig({ NODE_ENV: 'test', WEB_DIST_DIR: dist, SYNC_ADMIN_TOKEN: 'token' });
    const syncService = { refreshAll: async () => ({}) } as never;
    server = await listen(createApp({ db, config, syncService, catalogStore }));
  });

  afterEach(async () => {
    await server.close();
    db.close();
  });

  afterAll(() => {
    fs.rmSync(dist, { recursive: true, force: true });
    fs.rmSync(work, { recursive: true, force: true });
  });

  const get = (target: string, headers: Record<string, string> = BROWSER) => fetchRaw(server.port, target, headers);
  const mensaText = async () => (await get('/api/mensa', PLAIN)).body.toString();

  it.each(['/api/mensa', '/api/campus'])('sends %s gzipped, or inflated to a client that takes no gzip', async (target) => {
    const gzipped = await get(target);
    const plain = await get(target, PLAIN);
    const brotliOnly = await get(target, { 'Accept-Encoding': 'br' });

    expect(gzipped.headers).toMatchObject({ 'content-encoding': 'gzip', 'content-length': String(gzipped.body.length) });
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(brotliOnly.headers['content-encoding']).toBeUndefined();
    expect(plain.headers['content-length']).toBe(String(plain.body.length));
    expect(zlib.gunzipSync(gzipped.body).equals(plain.body)).toBe(true);
    expect(brotliOnly.body.equals(plain.body)).toBe(true);
    for (const answer of [gzipped, plain, brotliOnly]) {
      expect(answer.headers).toMatchObject({ etag: plain.headers.etag, vary: 'Accept-Encoding', 'cache-control': 'no-store' });
      expect(answer.headers['content-type']).toBe('application/json; charset=utf-8');
    }
  });

  it('answers a revalidation with 304, whichever encoding asks', async () => {
    const etag = (await get('/api/mensa')).headers.etag!;

    for (const headers of [BROWSER, PLAIN]) {
      const again = await get('/api/mensa', { ...headers, 'If-None-Match': etag });
      expect(again.status).toBe(304);
      expect(again.body).toHaveLength(0);
      expect(again.headers['content-encoding']).toBeUndefined();
    }
  });

  it('answers HEAD with the plain length and no body', async () => {
    const length = (await get('/api/mensa', PLAIN)).body.length;

    const head = await fetchRaw(server.port, '/api/mensa', BROWSER, { method: 'HEAD' });

    expect(head.headers['content-length']).toBe(String(length));
    expect(head.headers['content-encoding']).toBeUndefined();
    expect(head.body).toHaveLength(0);
  });

  it('changes an answer as soon as its data changes, by this process or another', async () => {
    const first = await get('/api/mensa', PLAIN);

    writeMenu(db, '2099-01-02', 'Kichererbsen-Curry');
    expect(await mensaText()).toContain('Kichererbsen-Curry');

    const other = new Database(databaseFile);
    writeMenu(other, '2099-01-03', 'Semmelknödel');
    other.close();
    expect(await mensaText()).toContain('Semmelknödel');
    expect((await get('/api/mensa', { 'If-None-Match': first.headers.etag! })).status).toBe(200);
  });

  it('changes an answer when the operator reloads the catalog', async () => {
    expect(await mensaText()).not.toContain('Mensa Neubau');
    const file = path.join(overrideDir, 'canteens.json');
    const catalog = JSON.parse(fs.readFileSync(file, 'utf8')) as { canteens: { id: string; name: string }[] };
    catalog.canteens.find((canteen) => canteen.id === CANTEEN)!.name = 'Mensa Neubau';
    fs.writeFileSync(file, JSON.stringify(catalog));

    await fetchRaw(server.port, '/api/sync/refresh', { Authorization: 'Bearer token' }, { method: 'POST' });

    expect(await mensaText()).toContain('Mensa Neubau');
  });

  it.each([
    ['br', 'gzip, deflate, br', zlib.brotliDecompressSync],
    ['gzip', 'gzip, deflate', zlib.gunzipSync],
    [undefined, 'identity', (body: Buffer) => body],
  ] as const)('serves a built asset as %s, with the headers of the file', async (encoding, accept, decode) => {
    // HEAD goes to express.static, so it says which headers the file has
    const file = await fetchRaw(server.port, '/assets/index-abc.js', {}, { method: 'HEAD' });

    const res = await get('/assets/index-abc.js', { 'Accept-Encoding': accept });

    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBe(encoding);
    expect(res.headers['content-length']).toBe(String(res.body.length));
    expect(decode(res.body).toString()).toBe(BUNDLE);
    for (const name of ['content-type', 'cache-control', 'etag', 'last-modified', 'accept-ranges']) {
      expect(res.headers[name]).toBe(file.headers[name]);
    }
    expect(res.headers.vary).toBe('Accept-Encoding');
  });

  it('answers a revalidated asset with 304', async () => {
    const { headers } = await get('/assets/index-abc.js');

    const byTag = await get('/assets/index-abc.js', { ...BROWSER, 'If-None-Match': headers.etag! });
    const byDate = await get('/assets/index-abc.js', { ...BROWSER, 'If-Modified-Since': headers['last-modified']! });

    expect([byTag.status, byDate.status]).toEqual([304, 304]);
  });

  it('sends a part of an asset as it lies in the file, never compressed', async () => {
    const res = await get('/assets/index-abc.js', { ...BROWSER, Range: 'bytes=0-4999' });

    expect(res.status).toBe(206);
    expect(res.headers['content-encoding']).toBeUndefined();
    expect(res.body.toString()).toBe(BUNDLE.slice(0, 5_000));
  });
});
