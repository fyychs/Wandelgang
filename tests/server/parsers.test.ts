import { describe, expect, it } from 'vitest';
import { test, fc } from '@fast-check/vitest';
import { NewsArticleSchema, type Library } from '@wandelgang/shared';
import { parseStudentenwerkDate, parseStudentenwerkHtml } from '../../packages/server/src/fetchers/mensaParser.ts';
import { loadCatalogFromDisk } from '../../packages/server/src/catalog/catalogLoader.ts';
import { parseUbOpeningHoursHtml } from '../../packages/server/src/fetchers/libraryParser.ts';
import {
  findTuFilmProgramPath,
  parseHmKinoHtml,
  parseTuFilmProgramHtml,
  parseUkinoHtml,
} from '../../packages/server/src/fetchers/cinemaParser.ts';
import { extractZhsMeilisearchToken, parseZhsMultiSearchResponse } from '../../packages/server/src/fetchers/sportsParser.ts';
import { parseLmuMediaResponse, parseLmuNewsResponse } from '../../packages/server/src/fetchers/newsParser.ts';

const SAMPLE_MENSA_HTML = `
<div class="c-schedule__item">
  <strong>Montag, 30.11.2026</strong>
  <ul>
    <li class="c-menu-dish-list__item" data-essen-zusatz="" data-essen-allergene="So,GlW" data-essen-typ="v" data-essen-fleischlos="2">
      <span class="stwm-artname">Aktionsgericht</span>
      <p class="c-menu-dish__title">Kichererbsen-Curry mit Reis</p>
    </li>
    <li class="c-menu-dish-list__item" data-essen-zusatz="99" data-essen-allergene="Mi,Ei" data-essen-typ="f" data-essen-fleischlos="1">
      <span class="stwm-artname"></span>
      <p class="c-menu-dish__title">Käsespätzle mit Röstzwiebeln</p>
    </li>
    <li class="c-menu-dish-list__item" data-essen-zusatz="" data-essen-allergene="Fi" data-essen-typ="Fi" data-essen-fleischlos="0">
      <span class="stwm-artname">Tagesgericht 1</span>
      <p class="c-menu-dish__title">Seelachsfilet gebraten</p>
    </li>
    <li class="c-menu-dish-list__item" data-essen-zusatz="" data-essen-allergene="" data-essen-typ="S" data-essen-fleischlos="0">
      <span class="stwm-artname">Pizza</span>
      <p class="c-menu-dish__title">Pizza Salami</p>
    </li>
    <li class="c-menu-dish-list__item" data-essen-zusatz="" data-essen-allergene="" data-essen-typ="" data-essen-fleischlos="1">
      <span class="stwm-artname">Studitopf</span>
      <p class="c-menu-dish__title">Linsensuppe</p>
    </li>
    <li class="c-menu-dish-list__item" data-essen-zusatz="14" data-essen-allergene="Gl,GlG,Mi,Sc,ScW" data-essen-typ="" data-essen-fleischlos="0">
      <span class="stwm-artname">Dessert (Glas)</span>
      <p class="c-menu-dish__title">Mousse Walnussgeschmack</p>
    </li>
  </ul>
</div>
`;

describe('mensaParser', () => {
  it('parses Studentenwerk HTML dishes, dietary labels, allergens, and self-service prices', () => {
    const menus = parseStudentenwerkHtml(SAMPLE_MENSA_HTML, 'mensa-leopoldstr');
    expect(menus).toHaveLength(1);
    const day = menus[0]!;
    expect(day.date).toBe('2026-11-30');
    expect(day.dishes).toHaveLength(6);

    const [curry, spaetzle, fish, pizza, soup, mousse] = day.dishes;
    expect(curry?.labels).toContain('vegan');
    expect(curry?.labels).toContain('vegetarian');
    expect(curry?.allergens).toEqual(expect.arrayContaining(['soy', 'wheat']));
    expect(curry?.prices.students).toEqual({ basePrice: 0, pricePerUnit: 0.8, unit: '100g' });

    expect(spaetzle?.category).toBe('Aktionsgericht');
    expect(spaetzle?.labels).toEqual(expect.arrayContaining(['vegetarian', 'alcohol']));
    expect(spaetzle?.allergens).toEqual(expect.arrayContaining(['milk', 'eggs']));
    expect(spaetzle?.additives).toEqual([]);

    expect(fish?.labels).toContain('fish');
    expect(fish?.prices.students.basePrice).toBe(1.5);

    expect(pizza?.prices.students).toEqual({ basePrice: 4.5, pricePerUnit: 0, unit: null });
    expect(pizza?.labels).toEqual(expect.arrayContaining(['pork']));
    expect(pizza?.labels).not.toContain('meat');
    expect(soup?.prices.students).toEqual({ basePrice: 0, pricePerUnit: 0.33, unit: '100g' });

    // Official dessert example: fleischlos=0 is "not meatless", not "meat"; additive 14 is Gelatine.
    expect(mousse?.labels).toEqual([]);
    expect(mousse?.allergens).toEqual(expect.arrayContaining(['gluten', 'barley', 'milk', 'nuts', 'walnuts']));
    expect(mousse?.additives).toEqual(['gelatine']);
  });

  it('applies fixed prices for Mensa Lothstraße', () => {
    const menus = parseStudentenwerkHtml(SAMPLE_MENSA_HTML, 'mensa-lothstr');
    const fish = menus[0]?.dishes[2];
    expect(fish?.prices.students).toEqual({ basePrice: 1.0, pricePerUnit: 0, unit: null });
  });

  it('rejects invalid dates and never throws on arbitrary strings', () => {
    expect(parseStudentenwerkDate('30.13.2026')).toBeNull();
    expect(parseStudentenwerkDate('no date here')).toBeNull();
    expect(parseStudentenwerkDate('Montag, 01.12.2026')).toBe('2026-12-01');
  });

  test.prop([fc.string()])('parseStudentenwerkHtml never throws on malformed HTML', (raw) => {
    const menus = parseStudentenwerkHtml(raw, 'mensa-leopoldstr');
    expect(Array.isArray(menus)).toBe(true);
  });
});

describe('libraryParser', () => {
  it('merges live UB table opening hours onto curated defaults and keeps newly listed libraries', () => {
    const html = `
      <table>
        <tr><td>Standort</td><td>Öffnungszeiten</td></tr>
        <tr><td>UB.info</td><td>Montag – Freitag 9 – 18 Uhr</td></tr>
        <tr><td>Fachbibliothek Historicum</td><td>Montag – Freitag 8 – 21 Uhr Samstag 10 – 18 Uhr (Bauarbeiten)</td></tr>
        <tr><td>Fachbibliothek Mathematik und Physik</td><td>Montag – Freitag 8 – 20 Uhr</td></tr>
      </table>
    `;
    const libs = parseUbOpeningHoursHtml(html, loadCatalogFromDisk().data.libraries);
    const historicum = libs.find((l) => l.id === 'fb-historicum');
    expect(historicum?.openingHours.find((s) => s.day === 'mon')?.end).toBe('21:00');
    expect(historicum?.note).toBe('Bauarbeiten');
    expect(libs.some((l) => l.name === 'Fachbibliothek Mathematik und Physik')).toBe(true);
    expect(libs.some((l) => l.name === 'UB.info')).toBe(false);
  });

  it('keeps curated metadata, overrides hours and notes from live rows, and appends unknown locations with a category', () => {
    const baseline: Library[] = [
      {
        id: 'zentralbibliothek',
        name: 'Zentralbibliothek',
        category: 'central',
        address: 'Ludwigstr. 23, 80539 München',
        coordinates: null,
        rawHoursText: 'Montag – Freitag 8 – 22 Uhr',
        openingHours: [{ day: 'mon', start: '08:00', end: '22:00' }],
        websiteUrl: 'https://www.ub.lmu.de/',
        reservationUrl: null,
        note: 'Alte Notiz',
        noteEn: 'Old note',
        phone: '089 2180-2180',
        subjectAreas: [],
        facilities: ['WLAN'],
        areas: [],
      },
      {
        id: 'fb-historicum',
        name: 'Fachbibliothek Historicum',
        category: 'subject',
        address: 'Historicum, Schellingstraße 12',
        coordinates: { latitude: 48.15, longitude: 11.57 },
        rawHoursText: 'Montag – Freitag 8 – 20 Uhr',
        openingHours: [{ day: 'mon', start: '08:00', end: '20:00' }],
        websiteUrl: 'https://www.ub.lmu.de/historicum',
        reservationUrl: null,
        note: null,
        noteEn: null,
        phone: null,
        subjectAreas: ['Geschichte'],
        facilities: [],
        areas: [],
      },
      {
        id: 'fb-mathematik-physik',
        name: 'Fachbibliothek Mathematik und Physik',
        category: 'subject',
        address: 'Theresienstr. 39',
        coordinates: null,
        rawHoursText: 'Montag – Freitag 9 – 21 Uhr',
        openingHours: [{ day: 'mon', start: '09:00', end: '21:00' }],
        websiteUrl: 'https://www.ub.lmu.de/mathematik',
        reservationUrl: null,
        note: 'Nur mit Anmeldung',
        noteEn: 'Registration required',
        phone: null,
        subjectAreas: ['Mathematik'],
        facilities: [],
        areas: [],
      },
    ];
    const html = `
      <table>
        <tr><td>Standort</td><td>Öffnungszeiten</td></tr>
        <tr><td>Telefon- und Chat-Auskunft</td><td>Montag – Freitag 9 – 18 Uhr</td></tr>
        <tr><td>Ausleih- und Ausstellungshalle</td><td>Montag – Freitag 8 – 23 Uhr</td></tr>
        <tr><td>Fachbibliothek Historicum</td><td>Montag – Freitag 9 – 22 Uhr (Sanierung)</td></tr>
        <tr><td>Fachbibliothek Mathematik</td><td>Montag – Freitag 8 – 20 Uhr</td></tr>
        <tr><td>Lernzentrum Amalienstraße</td><td>Montag – Sonntag 9 – 24 Uhr</td></tr>
        <tr><td>Handschriftenlesesaal</td><td>Montag – Freitag 10 – 17 Uhr</td></tr>
      </table>
    `;
    const merged = parseUbOpeningHoursHtml(html, baseline);

    // 3 baselines plus 2 appended unknown locations; service rows and the header are dropped.
    expect(merged).toHaveLength(5);

    const historicum = merged.find((l) => l.id === 'fb-historicum');
    expect(historicum?.openingHours.find((s) => s.day === 'mon')?.end).toBe('22:00');
    expect(historicum?.note).toBe('Sanierung');
    expect(historicum?.noteEn).toBeNull();
    expect(historicum?.address).toBe('Historicum, Schellingstraße 12');
    expect(historicum?.subjectAreas).toEqual(['Geschichte']);

    // Prefix match onto the longer curated name; without a live note the curated note and translation survive.
    const mathematik = merged.find((l) => l.id === 'fb-mathematik-physik');
    expect(mathematik?.rawHoursText).toBe('Montag – Freitag 8 – 20 Uhr');
    expect(mathematik?.note).toBe('Nur mit Anmeldung');
    expect(mathematik?.noteEn).toBe('Registration required');

    // The Ausleih- und Ausstellungshalle row maps onto the Zentralbibliothek baseline.
    const zentral = merged.find((l) => l.id === 'zentralbibliothek');
    expect(zentral?.rawHoursText).toBe('Montag – Freitag 8 – 23 Uhr');
    expect(zentral?.note).toBe('Alte Notiz');
    expect(zentral?.phone).toBe('089 2180-2180');

    // Unknown locations are appended with slug ids, category classification, and UB defaults.
    const lernzentrum = merged.find((l) => l.id === 'ub-lernzentrum-amalienstrasse');
    expect(lernzentrum).toMatchObject({
      category: 'study_center',
      address: 'LMU München',
      websiteUrl: 'https://www.ub.lmu.de/de/standorte/regulaere-oeffnungszeiten.html',
      reservationUrl: 'https://auth.anny.eu/start-session?entityId=https://lmuidp.lrz.de/idp/shibboleth',
    });
    expect(lernzentrum?.openingHours.find((s) => s.day === 'sun')?.end).toBe('24:00');
    expect(merged.find((l) => l.name === 'Handschriftenlesesaal')?.category).toBe('central');

    expect(merged.map((l) => l.name)).toEqual([
      'Fachbibliothek Historicum',
      'Fachbibliothek Mathematik und Physik',
      'Handschriftenlesesaal',
      'Lernzentrum Amalienstraße',
      'Zentralbibliothek',
    ]);
  });

  it('reads the UB page sections: main-building services and departments become areas, punctuation does not split names', () => {
    const library = (id: string, name: string, category: Library['category']): Library => ({
      id,
      name,
      category,
      address: 'Geschwister-Scholl-Platz 1, 80539 München',
      coordinates: { latitude: 48.15, longitude: 11.58 },
      rawHoursText: 'Montag – Freitag 9 – 17 Uhr',
      openingHours: [{ day: 'mon', start: '09:00', end: '17:00' }],
      websiteUrl: 'https://www.ub.lmu.de/',
      reservationUrl: null,
      note: null,
      noteEn: null,
      phone: null,
      subjectAreas: [],
      facilities: [],
      areas: [{ name: 'Alter Bereich', hours: 'Montag 9 – 10 Uhr' }],
    });
    const baseline = [
      library('zentralbibliothek', 'Zentralbibliothek', 'central'),
      library('fb-recht', 'Fachbibliothek Rechtswissenschaft', 'subject'),
      library('fb-kunst', 'Fachbibliothek Kunstwissenschaften, Abteilung Kunstgeschichte', 'subject'),
    ];
    const html = `
      <h2>Standorte am LMU-Hauptgebäude</h2><h3>UB-Services im LMU-Hauptgebäude</h3>
      <h2></h2><table>
        <tr><td>UB.info</td><td>Montag – Freitag 9 – 18 Uhr</td></tr>
        <tr><td>Telefon- und Chat-Auskunft</td><td>Montag – Freitag 9 – 18 Uhr</td></tr>
        <tr><td>Ausleihbereich</td><td>Montag – Freitag 9 – 20 Uhr</td></tr>
        <tr><td>Rückgabeautomat und Ausleih- und Ausstellungshalle</td><td>Montag – Freitag 6:30 – 22 Uhr</td></tr>
      </table>
      <h3>Fachbibliotheken</h3><h2></h2><table>
        <tr><td>Fachbibliothek Rechtswissenschaft Abteilung Zivilrecht</td><td>Montag – Freitag 8 – 22 Uhr</td></tr>
        <tr><td>Fachbibliothek Rechtswissenschaft Abteilung Strafrecht</td><td>Montag – Freitag 8 – 20 Uhr</td></tr>
        <tr><td>Fachbibliothek Kunstwissenschaften Abteilung Kunstgeschichte</td><td>Montag – Freitag 9 – 20 Uhr</td></tr>
      </table>
      <h3>Lernzentren</h3><h2></h2><table>
        <tr><td>PC-Raum 9</td><td>Montag – Freitag 7 – 24 Uhr</td></tr>
      </table>
    `;
    const merged = parseUbOpeningHoursHtml(html, baseline);
    const byId = new Map(merged.map((lib) => [lib.id, lib]));

    // Services of the main building are areas of the central library; its own row still sets its hours
    expect(byId.get('zentralbibliothek')?.areas).toEqual([
      { name: 'UB.info', hours: 'Montag – Freitag 9 – 18 Uhr' },
      { name: 'Ausleihbereich', hours: 'Montag – Freitag 9 – 20 Uhr' },
    ]);
    expect(byId.get('zentralbibliothek')?.rawHoursText).toBe('Montag – Freitag 6:30 – 22 Uhr');

    // Departments: the first sets the hours, each is listed, none overwrites the other
    expect(byId.get('fb-recht')?.rawHoursText).toBe('Montag – Freitag 8 – 22 Uhr');
    expect(byId.get('fb-recht')?.areas).toEqual([
      { name: 'Abteilung Zivilrecht', hours: 'Montag – Freitag 8 – 22 Uhr' },
      { name: 'Abteilung Strafrecht', hours: 'Montag – Freitag 8 – 20 Uhr' },
    ]);

    // "X, Abteilung Y" in the catalog matches "X Abteilung Y" on the hours page
    expect(byId.get('fb-kunst')?.rawHoursText).toBe('Montag – Freitag 9 – 20 Uhr');
    expect(byId.get('fb-kunst')?.areas).toEqual([{ name: 'Alter Bereich', hours: 'Montag 9 – 10 Uhr' }]);

    // An unknown location takes its category from the section heading
    expect(byId.get('ub-pc-raum-9')?.category).toBe('study_center');
    expect(merged).toHaveLength(4);
  });

  it('keeps Testothek/Ausleihe hours separate from the main library schedule', () => {
    const html = `
      <table>
        <tr><td>Standort</td><td>Öffnungszeiten</td></tr>
        <tr><td>Fachbibliothek Psychologie, Pädagogik und Soziologie</td><td>Montag – Freitag 8 – 22 Uhr<br>Samstag 10 – 20 Uhr<br><br>Ausleihe von Tests:<br>Montag – Freitag 10 – 12 Uhr</td></tr>
      </table>
    `;
    const [library] = parseUbOpeningHoursHtml(html, []);
    expect(library?.rawHoursText).toBe('Montag – Freitag 8 – 22 Uhr Samstag 10 – 20 Uhr');
    expect(library?.openingHours.find((slot) => slot.day === 'mon')).toEqual({ day: 'mon', start: '08:00', end: '22:00' });
    expect(library?.areas).toEqual([{ name: 'Ausleihe von Tests', hours: 'Montag – Freitag 10 – 12 Uhr' }]);
  });
});

describe('cinemaParser', () => {
  it('parses U-Kino LMU screenings with director and year', () => {
    const html = `
      <div id="primary">
        <ul>
          <li>02.12.26: Scanners (R: David Cronenberg, 1981)</li>
          <li>09.12.26: Halloween Special (1992)</li>
          <li>Not a movie entry</li>
        </ul>
      </div>
    `;
    const items = parseUkinoHtml(html);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      host: 'lmu',
      title: 'Scanners',
      director: 'David Cronenberg',
      year: 1981,
      date: '2026-12-02T20:00:00',
    });
    expect(items[1]).toMatchObject({ title: 'Halloween Special', director: null, year: 1992 });
  });

  it('keeps the words behind the last parenthesis, and an unclosed one, in a U-Kino title', () => {
    const [closed, unclosed] = parseUkinoHtml(
      '<ul><li>02.12.26: Dune (R: Denis Villeneuve, 2021) Teil 2</li><li>09.12.26: Alien (R: Ridley Scott</li></ul>'
    );
    expect(closed).toMatchObject({ title: 'Dune Teil 2', director: 'Denis Villeneuve', year: 2021 });
    expect(unclosed).toMatchObject({ title: 'Alien (R: Ridley Scott', director: 'Ridley Scott', year: null });
  });

  // Markup of the rebuilt tu-film.de (2026-12-02): the homepage banner links the next film under a weekday date and no year,
  // and 0.1.20 turned it into a screening titled "Di, 08. Dezember" dated with the sync time
  it('finds the semester program in the TU-Film navigation and never reads the homepage banner as a screening', () => {
    const home = `
      <a class="upcoming" href="/program/ws2026/1514/"><img alt="Die Feuerzangenbowle Poster" /><div>Di, 08. Dezember</div></a>
      <nav><a class="active" href="/">Aktuelles</a> <a
        href="/program/ws2026/">Programm</a> <a href="/pages/tickets/">Tickets</a></nav>
      <article class="box programsummary"><h2>08. Dezember: <a href="/program/ws2026/1514/">Feuerzangenbowle</a></h2></article>`;
    expect(findTuFilmProgramPath(home)).toBe('/program/ws2026/');
    expect(findTuFilmProgramPath('<nav><a href="/">Aktuelles</a></nav>')).toBeNull();
    expect(parseTuFilmProgramHtml(home)).toEqual([]);
  });

  it('parses the TU-Film program table with date, venue, original version, and no row without a date', () => {
    const html = `
      <main><h1>Wintersemester 2026/2027</h1><div class="box plan"><table><tbody>
        <tr><td class="place">MUC</td><td class="weekday">Di,</td><td class="date">08. 12. &#39;26</td>
          <td class="title"><a href="/program/ws2026/1514/">Feuerzangenbowle</a>
          </td></tr>
        <tr><td class="place">GAR</td><td class="weekday">Do,</td><td class="date">22. 10. &#39;26</td>
          <td class="title"><a href="/program/ws2026/1504/">Minions &amp; Monsters</a>
          <i>(OV)</i></td></tr>
        <tr><td class="place">MUC</td><td class="weekday">Di,</td><td class="date">15. 12. &#39;26</td>
          <td class="title"><a href="/program/ws2026/1517/">Your Name</a> <i>(OmdU)</i></td></tr>
        <tr><td class="place">MUC</td><td class="weekday">Di,</td><td class="date">bald</td>
          <td class="title"><a href="/program/ws2026/1599/">Ohne Datum</a></td></tr>
      </tbody></table></div></main>`;
    const items = parseTuFilmProgramHtml(html);
    expect(items.map((item) => [item.title, item.date, item.isOriginalVersion, item.location])).toEqual([
      ['Feuerzangenbowle', '2026-12-08T20:00:00', false, 'TUM Carl-von-Linde-Hörsaal, Arcisstr. 21'],
      ['Minions & Monsters', '2026-10-22T20:00:00', true, 'TUM Garching, Maschinenwesen, Hörsaal MW 1801'],
      ['Your Name', '2026-12-15T20:00:00', true, 'TUM Carl-von-Linde-Hörsaal, Arcisstr. 21'],
    ]);
    expect(items[0]).toMatchObject({
      id: 'tum:/program/ws2026/1514/',
      host: 'tum',
      cinemaName: 'der tu film',
      url: 'https://www.tu-film.de/program/ws2026/1514/',
    });
  });

  it('parses HM Kino showcase cards with date, time, room, description, poster, and dedupe', () => {
    const html = `
      <div class="film-showcase" data-sid="999">
        <figure><img src="/bilder/bladerunner.jpg" /></figure>
        <div class="text_container"><h1>Blade Runner</h1><p>Ein Klassiker des Science-Fiction-Kinos.</p></div>
        <div class="film-info-text datum">05.12.26</div>
        <div class="film-info-text uhrzeit">20:15</div>
        <div class="film-info-text raum">HM Lothstraße 64, Raum A15</div>
      </div>
      <div class="film-showcase" data-sid="1000">
        <div class="text_container"><h1>Der mit dem Wolf tanzt (OV)</h1><p>Originalversion.</p></div>
        <div class="film-info-text datum">06.12.26</div>
      </div>
      <div class="film-showcase" data-sid="999">
        <div class="text_container"><h1>Duplikat</h1></div>
        <div class="film-info-text datum">07.12.26</div>
      </div>
    `;
    const items = parseHmKinoHtml(html);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      id: 'hm:999',
      host: 'hm',
      cinemaName: 'HM Kino',
      title: 'Blade Runner',
      director: null,
      year: null,
      date: '2026-12-05T20:15:00',
      isOriginalVersion: false,
      priceEur: 3.0,
      location: 'HM Lothstraße 64, Raum A15',
      url: 'https://www.unifilm.de/studentenkinos/muenchen_hm',
      description: 'Ein Klassiker des Science-Fiction-Kinos.',
      posterUrl: 'https://www.unifilm.de/bilder/bladerunner.jpg',
    });
    // Missing uhrzeit and raum fall back to 18:00 and the default HM location.
    expect(items[1]).toMatchObject({
      id: 'hm:1000',
      title: 'Der mit dem Wolf tanzt (OV)',
      date: '2026-12-06T18:00:00',
      isOriginalVersion: true,
      location: 'HM Lothstraße 64',
      posterUrl: null,
    });
  });

  it('returns no HM screenings for pages without showcase cards and skips cards without a parseable date', () => {
    expect(parseHmKinoHtml('<html><body><h1>Keine Filme</h1></body></html>')).toHaveLength(0);
    expect(parseHmKinoHtml('<div class="film-showcase"><h1>No date</h1></div>')).toHaveLength(0);
  });
});

describe('sportsParser', () => {
  it('extracts Meilisearch token from script and parses course-offer hits', () => {
    const html = '<script>window.UniNow = { MEILISEARCH_API_KEY: "abc123token" };</script>';
    expect(extractZhsMeilisearchToken(html)).toBe('abc123token');

    const courses = parseZhsMultiSearchResponse({
      results: [
        {
          hits: [
            { id: '1', type: 'course-offer', title: 'Bouldern', slug: 'bouldern', bookable: true },
            { id: '2', type: 'product-offer', title: 'Handtuch', slug: 'handtuch' },
            { id: '3', type: 'course-offer', title: 'Aikido', slug: 'aikido', booking_status: 'booked_out' },
          ],
        },
      ],
    });
    expect(courses).toHaveLength(2);
    expect(courses[0]).toMatchObject({ title: 'Aikido', isAvailable: false });
    expect(courses[1]).toMatchObject({ title: 'Bouldern', isAvailable: true });
  });

  it('returns an empty course list for malformed or empty payloads and no token for token-less HTML', () => {
    expect(extractZhsMeilisearchToken('<html><body>No script here.</body></html>')).toBeNull();

    expect(parseZhsMultiSearchResponse(null)).toEqual([]);
    expect(parseZhsMultiSearchResponse({})).toEqual([]);
    expect(parseZhsMultiSearchResponse({ results: [] })).toEqual([]);
    expect(parseZhsMultiSearchResponse({ results: [{ hits: null }] })).toEqual([]);
    expect(parseZhsMultiSearchResponse('not a payload')).toEqual([]);
  });

  it('reads the token from x-data attributes, resolves availability, tags, summaries, and dedupes by id', () => {
    const html = '<div x-data="{ meilisearch_token: &#34;zhs-key-2026&#34; }"></div>';
    expect(extractZhsMeilisearchToken(html)).toBe('zhs-key-2026');

    const courses = parseZhsMultiSearchResponse({
      results: [
        {
          hits: [
            {
              id: 7,
              type: 'course-offer',
              title: '  Volleyball  ',
              tags: { Sportart: ['Ballsport'], Standort: ['Olympia', 'Glockenbachwerkstatt'] },
              total_availability: 5,
              description: '<p>Kurzinfo:</p><p>Volleyball für alle Levels.</p>',
            },
            { id: 'yoga', name: 'Yoga', booking_status: 'booked_out', description: '<p>Yoga-Kurs</p>' },
            { id: 'yoga', name: 'Yoga Duplikat', booking_status: 'available' },
            { id: 'climbing', type: 'course-offer', title: 'Bouldern', slug: 'bouldern-kurs', total_availability: 0 },
          ],
        },
      ],
    });

    expect(courses).toHaveLength(3);
    expect(courses.map((course) => course.title)).toEqual(['Bouldern', 'Volleyball', 'Yoga']);

    const volleyball = courses.find((course) => course.title === 'Volleyball');
    expect(volleyball).toMatchObject({
      id: '7',
      category: 'Ballsport',
      location: 'Olympia, Glockenbachwerkstatt',
      availableSpots: 5,
      isAvailable: true,
      summary: 'Volleyball für alle Levels.',
    });
    expect(volleyball?.url).toContain('/offers/7');

    expect(courses.find((course) => course.title === 'Bouldern')).toMatchObject({
      availableSpots: 0,
      isAvailable: false,
    });
    expect(courses.find((course) => course.title === 'Bouldern')?.url).toContain('/offers/bouldern-kurs');
    expect(courses.find((course) => course.title === 'Yoga')).toMatchObject({
      availableSpots: null,
      isAvailable: false,
      category: null,
      summary: 'Yoga-Kurs',
    });
  });
});

describe('newsParser', () => {
  it('parses LMU Newsroom HAL+JSON and maps image URLs', () => {
    const batch = parseLmuNewsResponse({
      _embedded: {
        'rh:doc': [
          {
            identifier: 'news-1',
            fsType: 'Dataset',
            schema: 'Newsroom',
            route: '/de/newsroom/meldung-1.html',
            formData: {
              tt_title: { value: 'Neue Forschung an der LMU' },
              tt_date: { value: '2026-11-29T10:00:00Z' },
              tt_teaser_text: { value: 'Kurzer Einblick.' },
              tt_teaser_image: { value: { identifier: 'img-42' } },
            },
          },
          { fsType: 'Other', schema: 'Ignored' },
        ],
      },
    });
    expect(batch.articles).toHaveLength(1);
    expect(batch.imageIds).toEqual(['img-42.de_DE']);

    const media = parseLmuMediaResponse({
      _embedded: {
        'rh:doc': [
          {
            fsType: 'Media',
            identifier: 'img-42',
            resolutionsMetaData: { '1_1_format_m': { url: 'https://www.lmu.de/img/42.jpg' } },
          },
        ],
      },
    });
    expect(media.get('img-42')).toBe('https://www.lmu.de/img/42.jpg');
  });
});

describe('newsParser checks what it stores', () => {
  const article = (route: string, date = '2026-12-20') =>
    parseLmuNewsResponse({
      _embedded: {
        'rh:doc': [{ fsType: 'Dataset', schema: 'Newsroom', route, formData: { tt_title: { value: 'A' }, tt_date: { value: date } } }],
      },
    }).articles[0];

  it.each([
    ['/de/newsroom/a.html', 'https://www.lmu.de/de/newsroom/a.html'],
    ['https://www.lmu.de/de/newsroom/a.html', 'https://www.lmu.de/de/newsroom/a.html'],
    ['https://lmu.de/a', 'https://lmu.de/a'],
    ['@evil.example/a', 'https://www.lmu.de/@evil.example/a'],
    ['.evil.example', 'https://www.lmu.de/.evil.example'],
  ])("keeps the route %s on the newsroom's host", (route, url) => {
    expect(article(route)?.url).toBe(url);
  });

  it.each(['//evil.example/a', 'https://evil.example/a', 'https://www.lmu.de.evil.example/a', 'http://www.lmu.de/a', 'https://['])(
    'drops the article whose route is %s',
    (route) => {
      expect(article(route)).toBeUndefined();
    }
  );

  it.each(['2026-12-20', '2026-12-02T07:20:30.000Z', '2028-02-29T10:00:00+01:00'])('keeps an article dated %s', (date) => {
    expect(article('/a', date)?.publishedAt).toBe(date);
  });

  it.each(['999999-1-1', '2026-13-01', '2026-02-29', '20.12.2026', '2026-12-200', 'heute'])('drops an article dated %s', (date) => {
    expect(article('/a', date)).toBeUndefined();
  });

  it('does not serve a stored article whose date the client could not format', () => {
    const stored = { ...article('/a'), publishedAt: '999999-1-1' };
    expect(NewsArticleSchema.safeParse(stored).success).toBe(false);
  });
});
