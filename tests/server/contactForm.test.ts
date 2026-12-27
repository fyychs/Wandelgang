/**
 * The operator's contact form (S52, ADR 0007): it is configured together with the privacy section that covers it, the
 * imprint links it in both languages, and the privacy policy says where it runs and links that section. Without one,
 * neither page mentions a form.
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
import { displayAddress, injectPrivacyContactNotes, type ContactForm } from '../../packages/server/src/legal/contactForm.ts';
import { renderImprintPage } from '../../packages/server/src/legal/imprintPage.ts';

const IMPRINT_ENV = {
  IMPRINT_NAME: 'Test Operator',
  IMPRINT_STREET: 'Teststraße 1',
  IMPRINT_CITY: '80539 München',
  IMPRINT_EMAIL: 'imprint@example.org',
};
const CONTACT_ENV = {
  IMPRINT_CONTACT_URL_EN: 'https://contact.example.org/en/contact/app/',
  IMPRINT_CONTACT_URL_DE: 'https://contact.example.org/kontakt/app/',
  IMPRINT_CONTACT_PRIVACY_URL_EN: 'https://contact.example.org/privacy/#en-contact-form',
  IMPRINT_CONTACT_PRIVACY_URL_DE: 'https://contact.example.org/privacy/#de-contact-form',
};
const FORM: ContactForm = {
  url: { en: CONTACT_ENV.IMPRINT_CONTACT_URL_EN, de: CONTACT_ENV.IMPRINT_CONTACT_URL_DE },
  privacyUrl: { en: CONTACT_ENV.IMPRINT_CONTACT_PRIVACY_URL_EN, de: CONTACT_ENV.IMPRINT_CONTACT_PRIVACY_URL_DE },
};
const PRIVACY_SOURCE = path.resolve(import.meta.dirname, '../../packages/web/public/privacy.html');

function article(html: string, language: 'en' | 'de'): string {
  const start = html.indexOf(`<article id="${language}"`);
  return html.slice(start, html.indexOf('</article>', start));
}

describe('contact form configuration', () => {
  const load = (env: Record<string, string>) => loadServerConfig({ NODE_ENV: 'production', ...IMPRINT_ENV, ...env });

  it('has no contact form unless one is configured', () => {
    expect(load({}).imprint?.contactForm).toBeNull();
  });

  it('reads the form and its privacy section per language', () => {
    expect(load(CONTACT_ENV).imprint?.contactForm).toEqual(FORM);
  });

  it("uses the other language's address where one is missing", () => {
    const form = load({ IMPRINT_CONTACT_URL_DE: FORM.url.de, IMPRINT_CONTACT_PRIVACY_URL_EN: FORM.privacyUrl.en }).imprint?.contactForm;
    expect(form).toEqual({ url: { en: FORM.url.de, de: FORM.url.de }, privacyUrl: { en: FORM.privacyUrl.en, de: FORM.privacyUrl.en } });
  });

  it('refuses a form without the privacy section that covers it, and the reverse', () => {
    expect(() => load({ IMPRINT_CONTACT_URL_EN: FORM.url.en })).toThrow(/privacy section/);
    expect(() => load({ IMPRINT_CONTACT_PRIVACY_URL_DE: FORM.privacyUrl.de })).toThrow(/privacy section/);
  });

  it('accepts only https addresses without credentials', () => {
    expect(() => load({ ...CONTACT_ENV, IMPRINT_CONTACT_URL_EN: 'http://contact.example.org/' })).toThrow();
    expect(() => load({ ...CONTACT_ENV, IMPRINT_CONTACT_PRIVACY_URL_DE: 'https://user:pw@contact.example.org/' })).toThrow();
    expect(() => load({ ...CONTACT_ENV, IMPRINT_CONTACT_URL_DE: 'javascript:alert(1)' })).toThrow();
  });

  it('refuses a contact form without the imprint it belongs to', () => {
    expect(() => loadServerConfig({ NODE_ENV: 'test', ...CONTACT_ENV })).toThrow(/needs the imprint/);
  });
});

describe('contact form on the imprint', () => {
  const details = { name: 'Test Operator', careOf: null, street: 'Teststraße 1', city: '80539 München', email: 'imprint@example.org' };

  it('links the form under the email, in each language with its own address', () => {
    const html = renderImprintPage({ ...details, contactForm: FORM });
    expect(article(html, 'en')).toContain(`Contact form: <a href="${FORM.url.en}">contact.example.org/en/contact/app</a>`);
    expect(article(html, 'de')).toContain(`Kontaktformular: <a href="${FORM.url.de}">contact.example.org/kontakt/app</a>`);
  });

  it('shows no form when none is configured', () => {
    const html = renderImprintPage({ ...details, contactForm: null });
    expect(html).not.toMatch(/Contact form|Kontaktformular/);
  });

  it('shows addresses as people type them', () => {
    expect(displayAddress('https://contact.example.org/kontakt/app/')).toBe('contact.example.org/kontakt/app');
    expect(displayAddress('https://contact.example.org/')).toBe('contact.example.org');
  });
});

describe('contact form in the privacy policy', () => {
  const source = fs.readFileSync(PRIVACY_SOURCE, 'utf8');

  it('has one place for the sentence in each language, inside section 1', () => {
    for (const language of ['en', 'de'] as const) {
      const text = article(source, language);
      const marker = `<!-- wandelgang:contact-form:${language} -->`;
      expect(text.split(marker)).toHaveLength(2);
      expect(text.indexOf(marker)).toBeLessThan(text.indexOf('<h2>2.'));
    }
  });

  it('says where the form runs and links the section that covers it, in both languages', () => {
    const html = injectPrivacyContactNotes(source, FORM);
    expect(article(html, 'en')).toContain(
      `It runs on contact.example.org, not in this app, and the <a href="${FORM.privacyUrl.en}">privacy policy of contact.example.org</a> applies to it.`
    );
    expect(article(html, 'de')).toContain(
      `Es läuft auf contact.example.org, nicht in dieser App, und dafür gilt die <a href="${FORM.privacyUrl.de}">Datenschutzerklärung von contact.example.org</a>.`
    );
    expect(html).not.toContain('wandelgang:contact-form');
  });

  it('removes the places and says nothing about a form when there is none', () => {
    const html = injectPrivacyContactNotes(source, null);
    expect(html).not.toContain('wandelgang:contact-form');
    expect(html).not.toMatch(/contact form|Kontaktformular/i);
  });
});

describe('GET /privacy.html with a contact form', () => {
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
    dist = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-contact-'));
    fs.copyFileSync(PRIVACY_SOURCE, path.join(dist, 'privacy.html'));
    const config = loadServerConfig({
      NODE_ENV: 'test',
      DATABASE_PATH: ':memory:',
      FETCH_ON_STARTUP: 'false',
      WEB_DIST_DIR: dist,
      ...IMPRINT_ENV,
      ...CONTACT_ENV,
    });
    app = createApp({ db, config, syncService });
  });

  afterAll(() => {
    db.close();
    fs.rmSync(dist, { recursive: true, force: true });
  });

  it('serves the privacy policy with the sentence in both languages', async () => {
    const res = await request(app).get('/privacy.html');
    expect(res.status).toBe(200);
    expect(article(res.text, 'en')).toContain(`<a href="${FORM.privacyUrl.en}">`);
    expect(article(res.text, 'de')).toContain(`<a href="${FORM.privacyUrl.de}">`);
  });

  it('serves the imprint with the form linked', async () => {
    const res = await request(app).get('/imprint.html');
    expect(article(res.text, 'en')).toContain(`<a href="${FORM.url.en}">`);
    expect(article(res.text, 'de')).toContain(`<a href="${FORM.url.de}">`);
  });
});
