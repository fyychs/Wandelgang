/**
 * What is read from each kind of feed page: the parser, and where nothing was found the check of the frame it reads.
 * All of it is pure, with plain data in and out, because the page thread runs it (parseWorker.ts, ADR 0008).
 */
import type { CinemaHost, CinemaScreening, DailyMenu, Library } from '@wandelgang/shared';
import { isBrokenHmKinoPage, isBrokenHoursPage, isBrokenMensaPage, isBrokenTuFilmPage, isBrokenUkinoPage } from './answerChecks.ts';
import { findTuFilmProgramPath, parseHmKinoHtml, parseTuFilmProgramHtml, parseUkinoHtml } from './cinemaParser.ts';
import { parseUbOpeningHoursHtml } from './libraryParser.ts';
import { parseStudentenwerkHtml } from './mensaParser.ts';
import { parseZhsMultiSearchResponse } from './sportsParser.ts';

interface CinemaPage {
  parse(html: string): CinemaScreening[];
  isBroken(html: string, stored: readonly CinemaScreening[]): boolean;
}

const CINEMA_PAGES: Record<CinemaHost, CinemaPage> = {
  lmu: { parse: parseUkinoHtml, isBroken: isBrokenUkinoPage },
  tum: { parse: parseTuFilmProgramHtml, isBroken: isBrokenTuFilmPage },
  hm: { parse: parseHmKinoHtml, isBroken: isBrokenHmKinoPage },
};

const PAGE_READERS = {
  mensa: ({ html, canteenId, stored, todayIso }: { html: string; canteenId: string; stored: readonly DailyMenu[]; todayIso: string }) => {
    const menus = parseStudentenwerkHtml(html, canteenId);
    return { menus, broken: menus.length === 0 && stored.length > 0 && isBrokenMensaPage(html, stored, todayIso) };
  },
  libraries: ({ html, baselineLibraries }: { html: string; baselineLibraries: readonly Library[] }) => ({
    broken: isBrokenHoursPage(html),
    libraries: parseUbOpeningHoursHtml(html, baselineLibraries),
  }),
  // The answer is JSON, but each course description in it is HTML
  sports: ({ payload }: { payload: unknown }) => parseZhsMultiSearchResponse(payload),
  cinema: ({ host, html, stored }: { host: CinemaHost; html: string; stored: readonly CinemaScreening[] }) => {
    const page = CINEMA_PAGES[host];
    const screenings = page.parse(html);
    return { screenings, broken: screenings.length === 0 && stored.length > 0 && page.isBroken(html, stored) };
  },
  tuHome: ({ html }: { html: string }) => findTuFilmProgramPath(html),
};

export type PageKind = keyof typeof PAGE_READERS;
export type PageInput<K extends PageKind> = Parameters<(typeof PAGE_READERS)[K]>[0];
export type PageOutput<K extends PageKind> = ReturnType<(typeof PAGE_READERS)[K]>;

/** What a page thread is started with. */
export interface PageTask<K extends PageKind = PageKind> {
  kind: K;
  page: PageInput<K>;
}

export function readPageOfKind<K extends PageKind>({ kind, page }: PageTask<K>): PageOutput<K> {
  const read = PAGE_READERS[kind] as (input: PageInput<K>) => PageOutput<K>;
  return read(page);
}
