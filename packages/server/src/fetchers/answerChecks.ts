/**
 * What a fetched answer must look like before it may replace stored data. A page is small enough to parse. An empty
 * result carries the frame its parser reads and holds no entries: a closed week or an empty program clears the stored
 * entries, a maintenance page or a changed layout leaves them. The frame checks run only when a parser found nothing
 * (the hours page: on every change).
 */
import { parse } from 'node-html-parser';
import { z } from 'zod';
import {
  isUpcomingScreening,
  parseGermanOpeningHours,
  type CinemaScreening,
  type DailyMenu,
  type SyncSourceName,
} from '@wandelgang/shared';
import { readUbRows } from './libraryParser.ts';

/** The error text of an answer that was rejected because nothing could be read from it. */
export const NO_ENTRIES = 'No entries found';

/** The error text of a page that is over a limit and was not parsed. */
export const PAGE_TOO_LARGE = 'Page too large';

/** The error texts of a page whose thread was given up over its time limit or its heap limit (pageTime.ts). */
export const PAGE_TOO_SLOW = 'Page took too long to read';
export const PAGE_TOO_HEAVY = 'Page needs too much memory';

/**
 * The most a page may hold before it goes to node-html-parser, which needs memory for every element: 150 to 230 heap
 * bytes per page byte of tiny tags (9.0.20), so a page of about 1.5 MB was enough to pass the container's 256 MB. With up
 * to 30,000 tags in 1 MiB every page shape tried was parsed and queried under a 64 MB heap cap. A byte limit alone would
 * have to be far lower, too close to the size of a page with long attributes.
 */
export const MAX_PAGE_BYTES = 1024 * 1024;
export const MAX_PAGE_TAGS = 30_000;

/** The largest page each source's current run has measured; one run per source at a time (syncService). */
const largestPages = new Map<SyncSourceName, { bytes: number; tags: number }>();

/**
 * Measures a page before it goes to the parser. A page over a limit is logged with its size, as the run's status only
 * says "Page too large", and the source keeps its stored data.
 */
export function fitsParser(html: string, source: SyncSourceName): boolean {
  const bytes = Buffer.byteLength(html);
  let tags = 0;
  for (let at = html.indexOf('<'); at !== -1; at = html.indexOf('<', at + 1)) tags += 1;
  const largest = largestPages.get(source);
  largestPages.set(source, { bytes: Math.max(bytes, largest?.bytes ?? 0), tags: Math.max(tags, largest?.tags ?? 0) });
  const fits = bytes <= MAX_PAGE_BYTES && tags <= MAX_PAGE_TAGS;
  if (!fits) {
    console.error(
      `Sync of ${source}: a page of ${bytes} bytes and ${tags} tags is over the limit of ${MAX_PAGE_BYTES} bytes and ${MAX_PAGE_TAGS} tags; its data stays as stored`
    );
  }
  return fits;
}

/** Logs the run's largest page beside the limits, so that a page growing towards them shows before it reaches them. */
export function logLargestPage(source: SyncSourceName): void {
  const largest = largestPages.get(source);
  largestPages.delete(source);
  if (!largest) return;
  console.log(
    `Sync of ${source}: largest page ${largest.bytes} bytes and ${largest.tags} tags (limit ${MAX_PAGE_BYTES} bytes and ${MAX_PAGE_TAGS} tags)`
  );
}

// As sportsParser reads the answer, so that no description it parses escapes the check
const DescriptionsSchema = z.object({ results: z.array(z.object({ hits: z.array(z.unknown()).default([]) })) });
const DescribedHitSchema = z.object({ description: z.string() });

/** A sports course's description is HTML too and goes to the parser on its own. */
export function holdsOversizedDescription(payload: unknown): boolean {
  const answer = DescriptionsSchema.safeParse(payload);
  return (answer.data?.results ?? []).some(({ hits }) =>
    hits.some((hit) => {
      const described = DescribedHitSchema.safeParse(hit);
      return described.success && !fitsParser(described.data.description, 'sports');
    })
  );
}

/**
 * Dish elements that yielded no dish mean a changed layout. A page without the schedule frame may be a closure notice as
 * well as a new layout, so it keeps the stored menus only while one of their days is still to come: menus of past days
 * are no use to keep, and a closure would otherwise stay a failure until the canteen opens again.
 */
export function isBrokenMensaPage(html: string, stored: readonly DailyMenu[], todayIso: string): boolean {
  const root = parse(html);
  if (root.querySelector('li.c-menu-dish-list__item') !== null) return true;
  return root.querySelector('.c-schedule, .c-schedule__item') === null && stored.some((menu) => menu.date >= todayIso);
}

/** The hours page lists the libraries all year, so without a single readable row the catalog's hours would replace it. */
export function isBrokenHoursPage(html: string): boolean {
  return !readUbRows(html).some((row) => parseGermanOpeningHours(row.rawHours).length > 0);
}

/** A list item that starts with a day and a month is a program entry, whether or not the parser can read it. */
const DATED_ENTRY = /^\s*\d{1,2}\.\s*\d{1,2}\./;

export function isBrokenUkinoPage(html: string): boolean {
  const program = parse(html).querySelector('#primary');
  return program === null || program.querySelectorAll('ul > li').some((item) => DATED_ENTRY.test(item.text));
}

export function isBrokenTuFilmPage(html: string): boolean {
  const root = parse(html);
  return root.querySelector('table') === null || root.querySelector('td.title') !== null;
}

/**
 * The HM page has no frame of its own that would tell an empty program from a changed layout. Cards that yield nothing
 * are broken; so is a page without cards while a stored film is still to come. Once those have passed, an empty page is
 * taken as the program, so a finished semester does not stay a failure until the next one.
 */
export function isBrokenHmKinoPage(html: string, stored: readonly CinemaScreening[]): boolean {
  return parse(html).querySelector('.film-showcase') !== null || stored.some((screening) => isUpcomingScreening(screening));
}

const SportsAnswerSchema = z.object({ results: z.array(z.object({ hits: z.array(z.unknown()) })).min(1) });

/** Empty means the search answered with its list of hits, and the list is empty. */
export function isBrokenSportsAnswer(payload: unknown): boolean {
  const answer = SportsAnswerSchema.safeParse(payload);
  return !answer.success || (answer.data.results[0]?.hits.length ?? 0) > 0;
}

const EmptyNewsSchema = z.object({ _embedded: z.object({ 'rh:doc': z.array(z.unknown()).max(0) }) });

/** Empty means the newsroom answered with its result array, and the array is empty. */
export function isBrokenNewsAnswer(payload: unknown): boolean {
  return !EmptyNewsSchema.safeParse(payload).success;
}
