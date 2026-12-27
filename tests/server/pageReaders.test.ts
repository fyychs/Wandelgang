/**
 * What the page thread reads from each kind of page, called here on this thread: a readable page gives its entries, and a
 * page that yields none is broken only if it lost the frame its parser reads.
 */
import { describe, expect, it } from 'vitest';
import type { CinemaHost } from '@wandelgang/shared';
import { readPageOfKind } from '../../packages/server/src/fetchers/pageReaders.ts';
import { hmPage, hoursPage, mensaPage, sportsAnswer, TU_HOME, tuPage, ukinoPage } from './syncStubs.ts';

const STORED_DAY = [{ date: '2099-12-30', dishes: [], closed: null }];
const mensa = (html: string) =>
  readPageOfKind<'mensa'>({ kind: 'mensa', page: { html, canteenId: 'x', stored: STORED_DAY, todayIso: '2026-12-23' } });
const cinema = (host: CinemaHost, html: string, stored = readScreenings('lmu', ukinoPage('12.01.99: Film A'))) =>
  readPageOfKind<'cinema'>({ kind: 'cinema', page: { host, html, stored } });
function readScreenings(host: CinemaHost, html: string) {
  return readPageOfKind<'cinema'>({ kind: 'cinema', page: { host, html, stored: [] } }).screenings;
}

describe('reading each kind of page', () => {
  it('reads the dishes of a canteen page and calls one without its frame broken', () => {
    expect(mensa(mensaPage('Linsen'))).toMatchObject({ broken: false, menus: [{ date: '2099-12-30', dishes: [{ title: 'Linsen' }] }] });
    expect(mensa(mensaPage())).toMatchObject({ broken: false, menus: [] });
    expect(mensa('<h1>Wartung</h1>')).toEqual({ broken: true, menus: [] });
  });

  it('reads the hours page and calls one without a readable row broken', () => {
    const read = (html: string) => readPageOfKind<'libraries'>({ kind: 'libraries', page: { html, baselineLibraries: [] } });
    expect(read(hoursPage('Montag – Freitag 8 – 21 Uhr')).broken).toBe(false);
    expect(read('<p>Die Zeiten stehen jetzt woanders.</p>')).toEqual({ broken: true, libraries: [] });
  });

  it('reads the courses of a sports answer', () => {
    const courses = readPageOfKind<'sports'>({ kind: 'sports', page: { payload: sportsAnswer('Yoga') } });
    expect(courses.map((course) => course.title)).toEqual(['Yoga']);
  });

  it.each<[CinemaHost, string, string]>([
    ['lmu', ukinoPage('12.01.99: Film A'), 'Film A'],
    ['tum', tuPage('Dune'), 'Dune'],
    ['hm', hmPage('Film B'), 'Film B'],
  ])('reads the screenings of the %s cinema and calls a maintenance page broken', (host, html, title) => {
    expect(cinema(host, html).screenings.map((screening) => screening.title)).toEqual([title]);
    expect(cinema(host, '<h1>Wartung</h1>', readScreenings(host, html))).toEqual({ broken: true, screenings: [] });
  });

  it('calls a canteen page with dishes it cannot read broken, and one whose stored days have passed not', () => {
    expect(mensa(mensaPage('')).broken).toBe(true);
    const page = {
      html: '<h1>Betriebsferien</h1>',
      canteenId: 'x',
      stored: [{ date: '2000-12-30', dishes: [], closed: null }],
      todayIso: '2026-12-23',
    };
    expect(readPageOfKind<'mensa'>({ kind: 'mensa', page }).broken).toBe(false);
  });

  it.each<[string, CinemaHost, string, boolean]>([
    ['a dated entry it cannot read', 'lmu', ukinoPage('2.1.99: Film A'), true],
    ['an empty program', 'lmu', '<div id="primary"><p>Programm folgt.</p></div>', false],
    ['a film it cannot read', 'tum', '<table><tr><td class="title">Dune</td></tr></table>', true],
    ['an empty program table', 'tum', '<table></table>', false],
  ])('tells a changed layout from %s', (_name, host, html, broken) => {
    expect(cinema(host, html)).toEqual({ broken, screenings: [] });
  });

  it('finds the program page the TU-Film homepage links', () => {
    expect(readPageOfKind<'tuHome'>({ kind: 'tuHome', page: { html: TU_HOME } })).toBe('/program/ss2099/');
  });
});
