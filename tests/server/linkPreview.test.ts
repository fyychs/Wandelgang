/**
 * Every public page has a link preview (S50): the app's routes and both legal pages carry the Open Graph and Twitter
 * card tags, one calm description, a canonical address equal to og:url, and only absolute https URLs; the image they
 * name answers 200 as a 1200 × 630 PNG under 1 MB, and the legal pages keep their noindex (S47).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'node-html-parser';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import type { Express } from 'express';
import { createApp } from '../../packages/server/src/app.ts';
import { loadServerConfig } from '../../packages/server/src/config.ts';
import { openDatabase } from '../../packages/server/src/db/database.ts';
import type { HttpFetcher } from '../../packages/server/src/fetchers/httpClient.ts';
import { createSyncService } from '../../packages/server/src/fetchers/syncService.ts';
import { createCachedTranslator } from '../../packages/server/src/fetchers/translator.ts';

const ORIGIN = 'https://campus.example.org';
const APP_PAGES = ['/', '/mensa', '/rooms', '/libraries', '/timeline', '/campus', '/settings'];
const LEGAL_PAGES = ['/imprint.html', '/privacy.html'];
const REQUIRED = [
  'og:title',
  'og:description',
  'og:url',
  'og:type',
  'og:site_name',
  'og:locale',
  'og:locale:alternate',
  'og:image',
  'og:image:width',
  'og:image:height',
  'og:image:alt',
  'twitter:card',
  'description',
];
// Every tag whose value is an address; each must be absolute https
const URL_TAGS = ['og:url', 'og:image', 'og:image:secure_url', 'twitter:image'];

interface Preview {
  tags: Map<string, string>;
  canonical: string | undefined;
  title: string | undefined;
  robots: string | undefined;
}

function readPreview(html: string): Preview {
  const head = parse(html).querySelector('head');
  const tags = new Map<string, string>();
  for (const meta of head?.querySelectorAll('meta') ?? []) {
    const key = meta.getAttribute('property') ?? meta.getAttribute('name');
    const content = meta.getAttribute('content');
    if (key && content !== undefined) tags.set(key, content);
  }
  return {
    tags,
    canonical: head?.querySelector('link[rel="canonical"]')?.getAttribute('href'),
    title: head?.querySelector('title')?.text,
    robots: tags.get('robots'),
  };
}

/** Width and height from a PNG's IHDR chunk. */
function pngSize(png: Buffer): [number, number] {
  expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe('link preview on every public page (S50)', () => {
  let app: Express;
  let db: Database.Database;
  let dist: string;

  beforeAll(() => {
    db = openDatabase(':memory:', { customRoomfinderSeed: { streets: [], buildings: [], floors: [], rooms: [] } });
    const offline = () => Promise.resolve({ ok: false as const, error: 'offline' });
    const fetcher: HttpFetcher = { getText: offline, getTextConditional: offline, getJson: offline, postJson: offline, postText: offline };
    const syncService = createSyncService({
      db,
      fetcher,
      translator: createCachedTranslator(db, null),
      refreshIntervalMinutes: 0,
      fetchOnStartup: false,
    });
    const webRoot = path.resolve(import.meta.dirname, '../../packages/web');
    dist = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-preview-'));
    for (const file of ['index.html', 'public/og-card.png', 'public/privacy.html']) {
      fs.copyFileSync(path.join(webRoot, file), path.join(dist, path.basename(file)));
    }
    const config = loadServerConfig({
      NODE_ENV: 'test',
      DATABASE_PATH: ':memory:',
      FETCH_ON_STARTUP: 'false',
      WEB_DIST_DIR: dist,
      PUBLIC_URL: ORIGIN,
      IMPRINT_NAME: 'Test Operator',
      IMPRINT_STREET: 'Teststraße 1',
      IMPRINT_CITY: '80539 München',
      IMPRINT_EMAIL: 'imprint@example.org',
    });
    app = createApp({ db, config, syncService });
  });

  afterAll(() => {
    db.close();
    fs.rmSync(dist, { recursive: true, force: true });
  });

  it.each([...APP_PAGES, ...LEGAL_PAGES])('%s carries every tag with absolute https URLs', async (page) => {
    const res = await request(app).get(page);
    expect(res.status).toBe(200);
    const { tags, canonical, title } = readPreview(res.text);

    for (const key of REQUIRED) expect(tags.get(key)?.trim(), `${page} ${key}`).toBeTruthy();
    expect(tags.get('twitter:card')).toBe('summary_large_image');
    expect(tags.get('og:site_name')).toBe('Wandelgang');
    expect(tags.get('og:title')).toBe(title);
    expect(tags.get('og:description')).toBe(tags.get('description'));
    expect(new Set([tags.get('og:locale'), tags.get('og:locale:alternate')])).toEqual(new Set(['de_DE', 'en_US']));

    // One calm sentence (S14): it ends with a full stop and holds no other sentence end and no exclamation mark
    const description = tags.get('description') ?? '';
    expect(description).toMatch(/\.$/);
    expect(description.slice(0, -1)).not.toMatch(/[.!?]\s|!/);

    expect(canonical).toBe(`${ORIGIN}${page}`);
    expect(tags.get('og:url')).toBe(canonical);
    for (const key of URL_TAGS) {
      const value = tags.get(key);
      if (value === undefined) continue;
      expect(new URL(value).protocol, `${page} ${key}`).toBe('https:');
      expect(value.startsWith(`${ORIGIN}/`), `${page} ${key}`).toBe(true);
    }
    expect(tags.get('og:image:secure_url')).toBe(tags.get('og:image'));
    expect(tags.get('twitter:image')).toBe(tags.get('og:image'));
  });

  it.each(LEGAL_PAGES)('%s keeps its noindex beside the preview', async (page) => {
    const res = await request(app).get(page);
    expect(res.headers['x-robots-tag']).toBe('noindex');
    expect(readPreview(res.text).robots).toBe('noindex');
  });

  it('serves the image the tags name: 200, a PNG of the stated size, under 1 MB', async () => {
    const { tags } = readPreview((await request(app).get('/')).text);
    const imagePath = new URL(tags.get('og:image') ?? '').pathname;
    const res = await request(app)
      .get(imagePath)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    const png = res.body as Buffer;
    expect(png.length).toBeLessThan(1024 * 1024);
    expect(pngSize(png)).toEqual([Number(tags.get('og:image:width')), Number(tags.get('og:image:height'))]);
    expect(pngSize(png)).toEqual([1200, 630]);
  });
});
