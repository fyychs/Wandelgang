/**
 * Open Graph share card, canonical SEO metadata, robots.txt, sitemap.xml, cross-origin share asset headers,
 * and 404 handling for unknown paths (S22: generic origin via optional PUBLIC_URL or sanitized Host/protocol;
 * S47: legal pages stay out of sitemap.xml and are never disallowed in robots.txt).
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
import {
  INDEXABLE_ROUTES,
  injectAppHead,
  isKnownAppRoute,
  META_END_MARKER,
  META_START_MARKER,
  normalizeAppPath,
  renderHeadMeta,
  renderRobotsTxt,
  renderSitemapXml,
  resolvePublicOrigin,
} from '../../packages/server/src/seo/meta.ts';

const IMPRINT_ENV = {
  IMPRINT_NAME: 'Test Operator',
  IMPRINT_STREET: 'Teststraße 1',
  IMPRINT_CITY: '80539 München',
  IMPRINT_EMAIL: 'imprint@example.org',
};

describe('SEO and Open Graph builders', () => {
  it('validates optional PUBLIC_URL configuration and rejects credentials or unsafe schemes', () => {
    expect(loadServerConfig({ NODE_ENV: 'test', PUBLIC_URL: 'https://campus.example.org/app/' }).publicUrl).toBe(
      'https://campus.example.org'
    );
    expect(loadServerConfig({ NODE_ENV: 'test', PUBLIC_URL: '' }).publicUrl).toBeNull();
    expect(() => loadServerConfig({ NODE_ENV: 'test', PUBLIC_URL: 'https://user:pass@campus.example.org' })).toThrow();
    expect(() => loadServerConfig({ NODE_ENV: 'test', PUBLIC_URL: 'javascript:alert(1)' })).toThrow();
  });

  it('normalizes paths, resolves safe origins, and rejects malformed Host headers', () => {
    expect(normalizeAppPath('/mensa/')).toBe('/mensa');
    expect(normalizeAppPath('/rooms?q=M%20118')).toBe('/rooms');
    expect(isKnownAppRoute('/mensa/')).toBe(true);
    expect(isKnownAppRoute('/does-not-exist')).toBe(false);

    expect(resolvePublicOrigin('https://pinned.example.org', 'http', 'evil.example')).toBe('https://pinned.example.org');
    expect(resolvePublicOrigin(null, 'https', 'campus.example.org')).toBe('https://campus.example.org');
    expect(resolvePublicOrigin(null, 'http', '127.0.0.1:3000')).toBe('http://127.0.0.1:3000');
    expect(resolvePublicOrigin(null, 'https', 'bad host/inject')).toBeNull();
    expect(resolvePublicOrigin(null, 'https', 'user@campus.example.org')).toBeNull();
  });

  it('drops the default port and lowercases the host, so every client gets one canonical origin', () => {
    expect(resolvePublicOrigin(null, 'https', 'campus.example.org:443')).toBe('https://campus.example.org');
    expect(resolvePublicOrigin(null, 'http', 'campus.example.org:80')).toBe('http://campus.example.org');
    expect(resolvePublicOrigin(null, 'https', 'Campus.Example.ORG')).toBe('https://campus.example.org');
    expect(resolvePublicOrigin(null, 'https', 'campus.example.org:8443')).toBe('https://campus.example.org:8443');
    expect(resolvePublicOrigin(null, 'http', 'campus.example.org:443')).toBe('http://campus.example.org:443');
    expect(resolvePublicOrigin(null, 'https', '[::1]:443')).toBe('https://[::1]');
    expect(resolvePublicOrigin(null, 'https', 'campus.example.org:99999')).toBeNull();
  });

  it('renders complete Open Graph, Twitter summary_large_image, canonical, and JSON-LD tags', () => {
    const head = renderHeadMeta('/', 'https://campus.example.org');
    expect(head).toContain('<title>Wandelgang — Campus-App für die LMU München</title>');
    expect(head).toContain('<link rel="canonical" href="https://campus.example.org/" />');
    expect(head).toContain('<meta property="og:image" content="https://campus.example.org/og-card.png" />');
    expect(head).toContain('<meta property="og:image:secure_url" content="https://campus.example.org/og-card.png" />');
    expect(head).toContain('<meta property="og:image:type" content="image/png" />');
    expect(head).toContain('<meta property="og:image:width" content="1200" />');
    expect(head).toContain('<meta property="og:image:height" content="630" />');
    expect(head).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(head).toContain('<script type="application/ld+json">');
    expect(head).toContain('"@type":"WebApplication"');

    const wrapped = injectAppHead(`<head>${META_START_MARKER}<title>old</title>${META_END_MARKER}</head>`, head);
    expect(wrapped).toContain('https://campus.example.org/og-card.png');
    expect(wrapped).not.toContain('<title>old</title>');
  });

  it('keeps legal pages out of sitemap.xml and never disallows them in robots.txt (S47)', () => {
    const robots = renderRobotsTxt('https://campus.example.org');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain('Disallow: /api/');
    expect(robots).toContain('Sitemap: https://campus.example.org/sitemap.xml');
    expect(robots).not.toMatch(/Disallow:.*(imprint|privacy)/i);

    const sitemap = renderSitemapXml('https://campus.example.org');
    for (const route of INDEXABLE_ROUTES) {
      expect(sitemap).toContain(`<loc>https://campus.example.org${route}</loc>`);
    }
    expect(sitemap).not.toContain('imprint.html');
    expect(sitemap).not.toContain('privacy.html');
    expect(sitemap).not.toContain('/settings');
  });
});

describe('HTTP SEO, share card, robots.txt, sitemap.xml, and 404 routes', () => {
  const openDbs: Database.Database[] = [];
  const tempDirs: string[] = [];

  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function createSeoApp(env: Record<string, string> = {}) {
    const db = openDatabase(':memory:', { customRoomfinderSeed: { streets: [], buildings: [], floors: [], rooms: [] } });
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

    const webRoot = path.resolve(import.meta.dirname, '../../packages/web');
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-seo-'));
    tempDirs.push(dist);
    fs.copyFileSync(path.join(webRoot, 'index.html'), path.join(dist, 'index.html'));
    fs.copyFileSync(path.join(webRoot, 'public/og-card.png'), path.join(dist, 'og-card.png'));
    fs.mkdirSync(path.join(dist, 'icons'), { recursive: true });
    fs.copyFileSync(path.join(webRoot, 'public/icons/icon-512.png'), path.join(dist, 'icons/icon-512.png'));

    const config = loadServerConfig({
      NODE_ENV: 'test',
      DATABASE_PATH: ':memory:',
      FETCH_ON_STARTUP: 'false',
      TRUST_PROXY: '1',
      WEB_DIST_DIR: dist,
      ...IMPRINT_ENV,
      ...env,
    });
    return createApp({ db, config, syncService });
  }

  it('serves absolute HTTPS Open Graph image tags for WhatsApp and route-specific SEO titles', async () => {
    const app = createSeoApp();

    const homeRes = await request(app)
      .get('/')
      .set('Host', 'campus.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('User-Agent', 'WhatsApp/2.23.20.0');
    expect(homeRes.status).toBe(200);
    expect(homeRes.headers['cache-control']).toBe('no-cache');
    expect(homeRes.text).toContain('<meta property="og:image" content="https://campus.example.org/og-card.png" />');
    expect(homeRes.text).toContain('<meta property="og:image:secure_url" content="https://campus.example.org/og-card.png" />');
    expect(homeRes.text).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(homeRes.text).toContain('<link rel="canonical" href="https://campus.example.org/" />');

    const headRes = await request(app).head('/').set('Host', 'campus.example.org').set('X-Forwarded-Proto', 'https');
    expect(headRes.status).toBe(200);

    const roomsRes = await request(app).get('/rooms?q=M+118').set('Host', 'campus.example.org').set('X-Forwarded-Proto', 'https');
    expect(roomsRes.status).toBe(200);
    expect(roomsRes.text).toContain('<title>Raumfinder &amp; Campus-Karte für die LMU München · Wandelgang</title>');
    expect(roomsRes.text).toContain('<link rel="canonical" href="https://campus.example.org/rooms" />');

    const portRes = await request(app).get('/mensa').set('Host', 'campus.example.org:443').set('X-Forwarded-Proto', 'https');
    expect(portRes.text).toContain('<link rel="canonical" href="https://campus.example.org/mensa" />');
    expect(portRes.text).toContain('<meta property="og:image" content="https://campus.example.org/og-card.png" />');
  });

  it('serves og-card.png and icons with Cross-Origin-Resource-Policy: cross-origin and cache headers', async () => {
    const app = createSeoApp();

    for (const asset of ['/og-card.png', '/icons/icon-512.png']) {
      const res = await request(app).get(asset);
      expect(res.status, asset).toBe(200);
      expect(res.headers['content-type'], asset).toMatch(/^image\/png/);
      expect(res.headers['cross-origin-resource-policy'], asset).toBe('cross-origin');
      expect(res.headers['cache-control'], asset).toContain('public, max-age=3600');
    }

    const headCard = await request(app).head('/og-card.png');
    expect(headCard.status).toBe(200);
    expect(headCard.headers['cross-origin-resource-policy']).toBe('cross-origin');
  });

  it('serves valid robots.txt and sitemap.xml, and returns 404 with noindex for unknown paths', async () => {
    const app = createSeoApp({ PUBLIC_URL: 'https://wandelgang.example.org' });

    const robots = await request(app).get('/robots.txt');
    expect(robots.status).toBe(200);
    expect(robots.headers['content-type']).toMatch(/^text\/plain/);
    expect(robots.text).toContain('Disallow: /api/');
    expect(robots.text).toContain('Sitemap: https://wandelgang.example.org/sitemap.xml');
    expect(robots.text).not.toMatch(/Disallow:.*(imprint|privacy)/i);

    const sitemap = await request(app).get('/sitemap.xml');
    expect(sitemap.status).toBe(200);
    expect(sitemap.headers['content-type']).toMatch(/^application\/xml/);
    expect(sitemap.text).toContain('<loc>https://wandelgang.example.org/</loc>');
    expect(sitemap.text).toContain('<loc>https://wandelgang.example.org/mensa</loc>');
    expect(sitemap.text).not.toContain('imprint.html');
    expect(sitemap.text).not.toContain('privacy.html');

    const missing = await request(app).get('/definitely-not-a-route');
    expect(missing.status).toBe(404);
    expect(missing.headers['x-robots-tag']).toBe('noindex');
  });
});
