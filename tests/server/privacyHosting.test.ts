/**
 * The operator's note on hosting (legal/hostingNote.ts): the privacy policy is the same file for every installation, so
 * where one runs and which logs are kept in front of it come from configuration, in both page languages, into section 4.
 * Without a note the generic text stands alone.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
import { injectPrivacyHostingNotes, type HostingNote } from '../../packages/server/src/legal/hostingNote.ts';

const NOTE: HostingNote = {
  en: 'This installation runs on a rented server in a data center. It keeps no access log.',
  de: 'Diese Installation läuft auf einem gemieteten Server in einem Rechenzentrum. Er führt kein Zugriffsprotokoll.',
};
const HOSTING_ENV = { PRIVACY_HOSTING_EN: NOTE.en, PRIVACY_HOSTING_DE: NOTE.de };
const PRIVACY_SOURCE = path.resolve(import.meta.dirname, '../../packages/web/public/privacy.html');
// The machines, places and providers of this project's own installation are listed in the names file, which stays in
// the private repository (export-ignored); the public mirror's snapshot check held this page against the same list
const NAMES_FILE = path.resolve(import.meta.dirname, '../../scripts/public-snapshot.names');

function article(html: string, language: 'en' | 'de'): string {
  const start = html.indexOf(`<article id="${language}"`);
  return html.slice(start, html.indexOf('</article>', start));
}

describe('hosting note configuration', () => {
  const load = (env: Record<string, string>) => loadServerConfig({ NODE_ENV: 'test', ...env });

  it('has no note unless one is configured', () => {
    expect(load({}).privacyHosting).toBeNull();
  });

  it('reads the note in both languages', () => {
    expect(load(HOSTING_ENV).privacyHosting).toEqual(NOTE);
  });

  it('refuses a note in only one language', () => {
    expect(() => load({ PRIVACY_HOSTING_EN: NOTE.en })).toThrow(/both languages/);
    expect(() => load({ PRIVACY_HOSTING_DE: NOTE.de })).toThrow(/both languages/);
  });

  it('refuses a note longer than a paragraph', () => {
    expect(() => load({ ...HOSTING_ENV, PRIVACY_HOSTING_DE: 'x'.repeat(1501) })).toThrow();
  });
});

describe('hosting note in the privacy policy', () => {
  const source = fs.readFileSync(PRIVACY_SOURCE, 'utf8');

  it('has one place for the note in each language, at the end of section 4', () => {
    for (const language of ['en', 'de'] as const) {
      const text = article(source, language);
      const marker = `<!-- wandelgang:hosting:${language} -->`;
      expect(text.split(marker)).toHaveLength(2);
      expect(text.indexOf(marker)).toBeGreaterThan(text.indexOf('<h2>4.'));
      expect(text.indexOf(marker)).toBeLessThan(text.indexOf('<h2>5.'));
    }
  });

  it.skipIf(!fs.existsSync(NAMES_FILE))('names no provider, place or machine of its own', () => {
    const patterns = fs
      .readFileSync(NAMES_FILE, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('#'))
      .map((line) => new RegExp(line));
    expect(patterns.length).toBeGreaterThan(5);
    expect(source.split('\n').filter((line) => patterns.some((pattern) => pattern.test(line)))).toEqual([]);
  });

  it('puts the note in each language as a paragraph of plain text', () => {
    const html = injectPrivacyHostingNotes(source, NOTE);
    expect(article(html, 'en')).toContain(`<p>${NOTE.en}</p>`);
    expect(article(html, 'de')).toContain(`<p>${NOTE.de}</p>`);
    expect(html).not.toContain('wandelgang:hosting');
    const marked = injectPrivacyHostingNotes(source, { en: '<b>Server</b> & co', de: '"Server"' });
    expect(article(marked, 'en')).toContain('<p>&lt;b&gt;Server&lt;/b&gt; &amp; co</p>');
    expect(article(marked, 'de')).toContain('<p>&quot;Server&quot;</p>');
  });

  it('removes the places when there is no note', () => {
    const html = injectPrivacyHostingNotes(source, null);
    expect(html).not.toContain('wandelgang:hosting');
    expect(html.length).toBeLessThan(source.length);
  });
});

describe('GET /privacy.html with a hosting note', () => {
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
    dist = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-hosting-'));
    fs.copyFileSync(PRIVACY_SOURCE, path.join(dist, 'privacy.html'));
    const config = loadServerConfig({
      NODE_ENV: 'test',
      DATABASE_PATH: ':memory:',
      FETCH_ON_STARTUP: 'false',
      WEB_DIST_DIR: dist,
      ...HOSTING_ENV,
    });
    app = createApp({ db, config, syncService });
  });

  afterAll(() => {
    db.close();
    fs.rmSync(dist, { recursive: true, force: true });
  });

  it('serves the policy with the note in both languages', async () => {
    const res = await request(app).get('/privacy.html');
    expect(res.status).toBe(200);
    expect(article(res.text, 'en')).toContain(`<p>${NOTE.en}</p>`);
    expect(article(res.text, 'de')).toContain(`<p>${NOTE.de}</p>`);
  });
});
