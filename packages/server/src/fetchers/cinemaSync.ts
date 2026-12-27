/**
 * Refresh of the three campus cinemas. Each site is read on its own, so one that is down or unreadable keeps its stored
 * screenings while the others are replaced, and the run counts as failed.
 */
import type Database from 'better-sqlite3';
import type { CinemaHost, CinemaScreening } from '@wandelgang/shared';
import { getAllCinemaScreenings, recordSyncFailure, recordSyncSuccess, saveCinemaScreenings } from '../db/cacheRepo.ts';
import { fitsParser, NO_ENTRIES, PAGE_TOO_LARGE } from './answerChecks.ts';
import type { HttpFetcher, HttpResult } from './httpClient.ts';
import { readPage } from './pageTime.ts';

const UKINO_URL = 'https://u-kino.de/programm/';
const TUFILM_URL = 'https://www.tu-film.de/';
const HMKINO_URL = 'https://www.unifilm.de/studentenkinos/muenchen_hm';

/** TU-Film lists the whole semester on a page whose path changes each semester; the homepage navigation links it. */
async function fetchTuFilmProgram(fetcher: HttpFetcher): Promise<HttpResult<string>> {
  const home = await fetcher.getText(TUFILM_URL);
  if (!home.ok) return home;
  if (!fitsParser(home.data, 'cinema')) return { ok: false, error: `der tu film: ${PAGE_TOO_LARGE}` };
  const read = await readPage('tuHome', { html: home.data });
  if (!read.ok) return { ok: false, error: `der tu film: ${read.error}` };
  if (!read.value) return { ok: false, error: 'The TU-Film homepage links no semester program' };
  return fetcher.getText(new URL(read.value, TUFILM_URL).href);
}

interface CinemaSite {
  host: CinemaHost;
  name: string;
  fetchPage(fetcher: HttpFetcher): Promise<HttpResult<string>>;
}

const SITES: readonly CinemaSite[] = [
  { host: 'lmu', name: 'U-Kino', fetchPage: (fetcher) => fetcher.getText(UKINO_URL) },
  { host: 'tum', name: 'der tu film', fetchPage: fetchTuFilmProgram },
  { host: 'hm', name: 'HM Kino', fetchPage: (fetcher) => fetcher.getText(HMKINO_URL) },
];

/** One site's screenings; with an error they are the stored ones, which stay. */
async function readSite(
  site: CinemaSite,
  fetcher: HttpFetcher,
  stored: CinemaScreening[]
): Promise<{ screenings: CinemaScreening[]; error: string | null }> {
  const keep = (error: string) => ({ screenings: stored, error });
  const page = await site.fetchPage(fetcher);
  if (!page.ok) return keep(page.error);
  if (!fitsParser(page.data, 'cinema')) return keep(`${site.name}: ${PAGE_TOO_LARGE}`);
  try {
    const read = await readPage('cinema', { host: site.host, html: page.data, stored });
    if (!read.ok) return keep(`${site.name}: ${read.error}`);
    if (read.value.broken) return keep(`${site.name}: ${NO_ENTRIES}`);
    return { screenings: read.value.screenings, error: null };
  } catch (err) {
    // The parser recurses over the page's nesting and can overflow the stack: that is this site's failure alone
    console.error(`The ${site.name} page could not be read:`, err);
    return keep(`${site.name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Replaces the screenings of every site that could be read. */
export async function syncCinema(
  db: Database.Database,
  fetcher: HttpFetcher,
  nowIso: string
): Promise<{ ok: boolean; itemCount: number; error: string | null }> {
  const stored = getAllCinemaScreenings(db);
  const reads = await Promise.all(
    SITES.map((site) =>
      readSite(
        site,
        fetcher,
        stored.filter((screening) => screening.host === site.host)
      )
    )
  );
  const errors = reads.flatMap((read) => read.error ?? []);
  const screenings = reads.flatMap((read) => read.screenings);
  // Not one site could be read: the table stays as it is
  if (errors.length < SITES.length) saveCinemaScreenings(db, screenings, nowIso);
  if (errors.length > 0) {
    const error = errors.join('; ');
    recordSyncFailure(db, 'cinema', error, nowIso);
    return { ok: false, itemCount: 0, error };
  }
  recordSyncSuccess(db, 'cinema', screenings.length, nowIso);
  return { ok: true, itemCount: screenings.length, error: null };
}
