/**
 * Operator imprint (ADR 0007): configuration is complete or refused, production never starts without it, the page
 * escapes every configured value, and /imprint.html serves it ahead of the SPA fallback. Both legal pages stay out of
 * search engines: a noindex header and meta tag, and no robots.txt rule that would keep crawlers from seeing them.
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
import { escapeHtml } from '../../packages/server/src/legal/htmlEscape.ts';
import { renderImprintPage, type ImprintDetails } from '../../packages/server/src/legal/imprintPage.ts';

const IMPRINT_ENV = {
  IMPRINT_NAME: 'Test Operator',
  IMPRINT_CARE_OF: 'c/o Test Address Service',
  IMPRINT_STREET: 'Teststraße 1',
  IMPRINT_CITY: '80539 München',
  IMPRINT_EMAIL: 'imprint@example.org',
};

const DETAILS: ImprintDetails = {
  name: 'Test Operator',
  careOf: null,
  street: 'Teststraße 1',
  city: '80539 München',
  email: 'imprint@example.org',
  contactForm: null,
};

describe('imprint configuration', () => {
  it('refuses to start in production without an imprint', () => {
    expect(() => loadServerConfig({ NODE_ENV: 'production' })).toThrow(/IMPRINT_NAME, IMPRINT_STREET, IMPRINT_CITY, IMPRINT_EMAIL/);
  });

  it('accepts a complete imprint in production, with the c/o line optional', () => {
    const config = loadServerConfig({ NODE_ENV: 'production', ...IMPRINT_ENV });
    expect(config.imprint).toEqual({ ...DETAILS, careOf: 'c/o Test Address Service' });

    const withoutCareOf = loadServerConfig({ NODE_ENV: 'production', ...IMPRINT_ENV, IMPRINT_CARE_OF: '' });
    expect(withoutCareOf.imprint?.careOf).toBeNull();
  });

  it('refuses a partial imprint in every environment', () => {
    expect(() => loadServerConfig({ NODE_ENV: 'development', IMPRINT_NAME: 'Test Operator' })).toThrow(/missing IMPRINT_STREET/);
    expect(() => loadServerConfig({ NODE_ENV: 'test', IMPRINT_CARE_OF: 'c/o Somewhere' })).toThrow(/missing IMPRINT_NAME/);
  });

  it('rejects an invalid email address', () => {
    expect(() => loadServerConfig({ NODE_ENV: 'production', ...IMPRINT_ENV, IMPRINT_EMAIL: 'not-an-email' })).toThrow();
  });

  it('leaves the imprint empty in development and tests when none is set', () => {
    expect(loadServerConfig({ NODE_ENV: 'test' }).imprint).toBeNull();
  });
});

describe('renderImprintPage', () => {
  it('shows the operator in English and German with a mailto link', () => {
    const html = renderImprintPage(DETAILS);
    expect(html).toContain('<h1>Imprint</h1>');
    expect(html).toContain('<h1>Impressum</h1>');
    expect(html).toContain('Provider (section 5 DDG)');
    expect(html).toContain('Anbieter (§ 5 DDG)');
    expect(html.match(/Teststraße 1/g)).toHaveLength(2);
    expect(html).toContain('<a href="mailto:imprint@example.org">imprint@example.org</a>');
    // AMSY's legal page form (S47): the AMSY copy with the app's green first, then the form, numbered sections and the version
    expect(html).toMatch(/<html lang="en" data-app="lmu">/);
    expect(html).toMatch(/<link rel="stylesheet" href="\/amsy\.css" \/>\s*<link rel="stylesheet" href="\/legal\.css" \/>/);
    expect(html).toContain('<main class="legal">');
    expect(html).toContain('<h2>1. Provider (section 5 DDG)</h2>');
    expect(html).toContain('<p class="legal-meta">Version 1.1 · Gültig ab 17. Dezember 2026</p>');
    expect(html).toContain('<meta name="robots" content="noindex" />');
  });

  it('escapes every configured value', () => {
    const html = renderImprintPage({ ...DETAILS, name: '<script>alert(1)</script>', careOf: 'c/o "Quotes" & Co' });
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('c/o &quot;Quotes&quot; &amp; Co');
    expect(escapeHtml(`<a href='x'>`)).toBe('&lt;a href=&#39;x&#39;&gt;');
  });

  it('says that no imprint is configured when there is none', () => {
    const html = renderImprintPage(null);
    expect(html).toContain('This installation has no imprint configured.');
    expect(html).toContain('Für diese Installation ist kein Impressum eingerichtet.');
  });
});

describe('GET /imprint.html', () => {
  const openDbs: Database.Database[] = [];

  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  function createTestApp(env: Record<string, string> = {}) {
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
    const config = loadServerConfig({ NODE_ENV: 'test', DATABASE_PATH: ':memory:', FETCH_ON_STARTUP: 'false', ...IMPRINT_ENV, ...env });
    return createApp({ db, config, syncService });
  }

  it('serves the configured imprint as HTML that is revalidated on every visit', async () => {
    const res = await request(createTestApp()).get('/imprint.html');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
    expect(res.text).toContain('c/o Test Address Service');
  });

  it('keeps both legal pages out of search engines, and only them', async () => {
    const webPublic = path.resolve(import.meta.dirname, '../../packages/web/public');
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-dist-'));
    try {
      fs.copyFileSync(path.join(webPublic, 'privacy.html'), path.join(dist, 'privacy.html'));
      fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Wandelgang</title>');
      const app = createTestApp({ WEB_DIST_DIR: dist });
      for (const page of ['/imprint.html', '/privacy.html']) {
        const res = await request(app).get(page);
        expect(res.status, page).toBe(200);
        expect(res.headers['x-robots-tag'], page).toBe('noindex');
        expect(res.text, page).toContain('<meta name="robots" content="noindex" />');
      }
      const appShell = await request(app).get('/mensa');
      expect(appShell.status).toBe(200);
      expect(appShell.headers['x-robots-tag']).toBeUndefined();
    } finally {
      fs.rmSync(dist, { recursive: true, force: true });
    }
    // A robots.txt rule against them would keep crawlers from ever seeing the noindex
    const robots = path.join(webPublic, 'robots.txt');
    const rules = fs.existsSync(robots) ? fs.readFileSync(robots, 'utf8') : '';
    expect(rules).not.toMatch(/^\s*Disallow:\s*\/(imprint|privacy)/im);
  });
});
