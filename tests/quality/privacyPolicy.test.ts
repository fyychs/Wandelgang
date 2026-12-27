/**
 * The privacy policy (packages/web/public/privacy.html) against the code: what the app's offline copy keeps, how long the
 * server counts requests per address, and which hosts the browser may load images from.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const policy = read('packages/web/public/privacy.html').replace(/\s+/g, ' ');

/** Each key of the offline copy (lib/apiClient.ts) and the words both languages of the policy use for it. */
const NAMED: Record<string, [string, string][]> = {
  mensa: [['menus', 'Speisepläne']],
  rooms_buildings: [["the Roomfinder's building list", 'die Gebäudeliste des Raumfinders']],
  building_: [['the buildings you opened', 'den Gebäuden, die du geöffnet hast']],
  libraries: [['opening hours', 'Öffnungszeiten']],
  timeline: [['semester dates', 'Semestertermine']],
  campus: [
    ['cinema', 'Kino'],
    ['sports', 'Sport'],
    ['news', 'Nachrichten'],
    ['clubs', 'Hochschulgruppen'],
    ['links', 'Links'],
    ['student benefits', 'Vorteile für Studierende'],
  ],
};

describe('the privacy policy', () => {
  it('names everything the offline copy keeps, in both languages', () => {
    const client = read('packages/web/src/lib/apiClient.ts');
    // The third argument of fetchValidated is the key of the stored copy; a template key such as `building_${id}` counts by its prefix
    const keys = [...client.matchAll(/fetchValidated\([^;]*?Schema, ['`]([a-z_]+)/g)].map((match) => match[1]);
    expect(new Set(keys)).toEqual(new Set(Object.keys(NAMED)));
    const offline = (start: string, end: string) => policy.slice(policy.indexOf(start), policy.indexOf(end, policy.indexOf(start)));
    const english = offline('<strong>Offline cache:</strong>', '</li>');
    const german = offline('<strong>Offline-Cache:</strong>', '</li>');
    for (const [key, words] of Object.entries(NAMED)) {
      for (const [en, de] of words) {
        expect(english, key).toContain(en);
        expect(german, key).toContain(de);
      }
    }
  });

  it('gives the longest time the rate limiter keeps a count: two of its one-minute windows', () => {
    // express-rate-limit's memory store moves a count into a second window before it drops it
    expect(read('packages/server/src/app.ts')).toContain('windowMs: 60_000');
    expect(policy).toContain('counts requests per IP address in its memory for at most two minutes');
    expect(policy).toContain('zählt er Anfragen pro IP-Adresse höchstens zwei Minuten lang');
  });

  it('lets the browser load images only from the hosts it names', () => {
    const app = read('packages/server/src/app.ts');
    const imgSrc = app.slice(app.indexOf('imgSrc: ['), app.indexOf(']', app.indexOf('imgSrc: [')));
    const hosts = [...imgSrc.matchAll(/'https:\/\/([^']+)'/g)].map((match) => match[1]);
    expect(hosts).toEqual(['lmuprod-media.e-spirit.cloud', 'www.unifilm.de', 'sgx.geodatenzentrum.de']);
    // The map tiles come from basemap.de's server, which the policy names as basemap.de / BKG
    for (const host of ['lmuprod-media.e-spirit.cloud', 'www.unifilm.de', 'basemap.de / BKG']) expect(policy).toContain(host);
  });
});
