/**
 * Periodic and on-demand upstream sync service for Mensa menus (31 active STWM locations),
 * UB Libraries, Campus Cinemas (U-Kino, TU-Film, HM Kino), ZHS Sports, and LMU News.
 * Uses HTTP ETag/body-hash caching and SQLite-cached deduplicated DE->EN translations.
 */
import type Database from 'better-sqlite3';
import type { Canteen, DailyMenu, Library, SyncSourceName } from '@wandelgang/shared';
import { createCatalogStore, type CatalogStore } from '../catalog/catalogLoader.ts';
import {
  getAllCanteenMenus,
  recordSyncFailure,
  recordSyncSuccess,
  saveCanteenMenus,
  saveCinemaScreenings,
  saveLibraries,
  saveNewsArticles,
  saveSportCourses,
} from '../db/cacheRepo.ts';
import { getHttpCacheEntry, hashResponseBody, normalizeTranslatableText, saveHttpCacheEntry } from '../db/translationCacheRepo.ts';
import type { HttpFetcher, HttpResult } from './httpClient.ts';
import { parseStudentenwerkHtml } from './mensaParser.ts';
import { parseUbOpeningHoursHtml } from './libraryParser.ts';
import { findTuFilmProgramPath, parseHmKinoHtml, parseTuFilmProgramHtml, parseUkinoHtml } from './cinemaParser.ts';
import { extractZhsMeilisearchToken, parseZhsMultiSearchResponse } from './sportsParser.ts';
import { parseLmuMediaResponse, parseLmuNewsResponse } from './newsParser.ts';
import type { TextTranslator } from './translator.ts';

const STUDENTENWERK_URL = 'https://www.studierendenwerk-muenchen-oberbayern.de/gastronomie/speiseplan/speiseplan_{id}_-de.html';
const UB_HOURS_URL = 'https://www.ub.lmu.de/de/standorte/regulaere-oeffnungszeiten.html';
const UKINO_URL = 'https://u-kino.de/programm/';
const TUFILM_URL = 'https://www.tu-film.de/';
const HMKINO_URL = 'https://www.unifilm.de/studentenkinos/muenchen_hm';
const ZHS_PAGE_URL = 'https://kurse.zhs-muenchen.de/de/muenchen';
const ZHS_SEARCH_URL = 'https://kurse.zhs-muenchen.de/services/search/multi-search';
const LMU_NEWS_URL = 'https://www.lmu.de/api/caas/30lmu.release.content/';
const LMU_MEDIA_URL = 'https://www.lmu.de/api/caas/00mm.release.content/';

/** Bump when a parser's output changes so unchanged upstream bodies are re-parsed once. */
// 3: Mensa titles and categories are normalized (textNormalizer.ts), so unchanged pages are parsed once more
const SYNC_PARSER_VERSION = 3;

export interface SyncService {
  refreshSource(source: SyncSourceName): Promise<{ ok: boolean; itemCount: number; error: string | null }>;
  refreshAll(): Promise<Record<SyncSourceName, { ok: boolean; itemCount: number; error: string | null }>>;
  start(): void;
  stop(): void;
}

export interface SyncServiceOptions {
  db: Database.Database;
  fetcher: HttpFetcher;
  translator: TextTranslator;
  catalogStore?: CatalogStore | undefined;
  refreshIntervalMinutes: number;
  fetchOnStartup: boolean;
}

async function fetchConditionalIfChanged(
  db: Database.Database,
  fetcher: HttpFetcher,
  url: string,
  nowIso: string,
  parserVersion = SYNC_PARSER_VERSION
): Promise<{ state: 'changed'; body: string } | { state: 'unchanged' } | { state: 'error'; error: string }> {
  const prev = getHttpCacheEntry(db, url);
  const versionChanged = prev?.parserVersion !== parserVersion;
  const res = await fetcher.getTextConditional(url, {
    etag: versionChanged ? null : (prev?.etag ?? null),
    lastModified: versionChanged ? null : (prev?.lastModified ?? null),
  });
  if (!res.ok) return { state: 'error', error: res.error };
  if (res.status === 'not_modified') return { state: 'unchanged' };

  const bodyHash = hashResponseBody(res.data);
  saveHttpCacheEntry(db, {
    url,
    etag: res.etag,
    lastModified: res.lastModified,
    bodyHash,
    checkedAt: nowIso,
    parserVersion,
  });
  if (!versionChanged && prev?.bodyHash === bodyHash) {
    return { state: 'unchanged' };
  }
  return { state: 'changed', body: res.data };
}

function collectDishTexts(menus: readonly DailyMenu[]): string[] {
  const texts: string[] = [];
  for (const menu of menus) {
    for (const dish of menu.dishes) {
      texts.push(dish.title);
      if (dish.category) texts.push(dish.category);
    }
  }
  return texts;
}

function applyDishTranslations(menus: readonly DailyMenu[], translated: ReadonlyMap<string, string>): void {
  for (const menu of menus) {
    for (const dish of menu.dishes) {
      dish.titleEn = translated.get(normalizeTranslatableText(dish.title)) ?? null;
      dish.categoryEn = dish.category ? (translated.get(normalizeTranslatableText(dish.category)) ?? null) : null;
    }
  }
}

async function enrichMenusWithTranslations(
  menusByCanteen: Map<string, DailyMenu[]>,
  translator: TextTranslator,
  nowIso: string
): Promise<void> {
  const texts = [...menusByCanteen.values()].flatMap(collectDishTexts);
  const translated = await translator.translateDeToEn(texts, nowIso);
  for (const menus of menusByCanteen.values()) {
    applyDishTranslations(menus, translated);
  }
}

async function syncMensa(
  db: Database.Database,
  fetcher: HttpFetcher,
  translator: TextTranslator,
  canteens: readonly Canteen[],
  nowIso: string
): Promise<{ ok: boolean; itemCount: number; error: string | null }> {
  const withUrl = canteens.filter((c) => c.urlId !== null);
  const parsedBatch = new Map<string, DailyMenu[]>();
  let successes = 0;
  let lastError: string | null = null;

  await Promise.all(
    withUrl.map(async (canteen) => {
      if (canteen.urlId === null) return;
      const url = STUDENTENWERK_URL.replace('{id}', String(canteen.urlId));
      const outcome = await fetchConditionalIfChanged(db, fetcher, url, nowIso);
      if (outcome.state === 'error') {
        lastError = outcome.error;
        return;
      }
      successes += 1;
      if (outcome.state === 'unchanged') return;
      const menus = parseStudentenwerkHtml(outcome.body, canteen.id);
      parsedBatch.set(canteen.id, menus);
    })
  );

  if (parsedBatch.size > 0) {
    await enrichMenusWithTranslations(parsedBatch, translator, nowIso);
    for (const [canteenId, menus] of parsedBatch) {
      saveCanteenMenus(db, canteenId, menus, nowIso);
    }
  }

  if (successes === 0 && lastError) {
    recordSyncFailure(db, 'mensa', lastError, nowIso);
    return { ok: false, itemCount: 0, error: lastError };
  }
  // Health reports the dishes held for all canteens, as Libraries reports its stored rows: counting only the changed
  // canteens' dishes, or the unchanged canteens after a 304, made the number swing from 1101 to 31 with the same data
  let count = 0;
  for (const menus of getAllCanteenMenus(db).values()) {
    for (const menu of menus) count += menu.dishes.length;
  }
  recordSyncSuccess(db, 'mensa', count, nowIso);
  return { ok: true, itemCount: count, error: null };
}

async function syncLibraries(
  db: Database.Database,
  fetcher: HttpFetcher,
  translator: TextTranslator,
  baselineLibraries: readonly Library[],
  nowIso: string
): Promise<{ ok: boolean; itemCount: number; error: string | null }> {
  const outcome = await fetchConditionalIfChanged(db, fetcher, UB_HOURS_URL, nowIso);
  if (outcome.state === 'error') {
    recordSyncFailure(db, 'libraries', outcome.error, nowIso);
    return { ok: false, itemCount: 0, error: outcome.error };
  }
  if (outcome.state === 'unchanged') {
    const existing = db.prepare('SELECT COUNT(*) AS cnt FROM libraries').get() as { cnt: number };
    recordSyncSuccess(db, 'libraries', existing.cnt, nowIso);
    return { ok: true, itemCount: existing.cnt, error: null };
  }
  const libraries = parseUbOpeningHoursHtml(outcome.body, baselineLibraries);
  const notesToTranslate = libraries.flatMap((lib) => (lib.note && !lib.noteEn ? [lib.note] : []));
  if (notesToTranslate.length > 0) {
    const translated = await translator.translateDeToEn(notesToTranslate, nowIso);
    for (const lib of libraries) {
      if (lib.note && !lib.noteEn) {
        lib.noteEn = translated.get(normalizeTranslatableText(lib.note)) ?? null;
      }
    }
  }
  saveLibraries(db, libraries, nowIso);
  recordSyncSuccess(db, 'libraries', libraries.length, nowIso);
  return { ok: true, itemCount: libraries.length, error: null };
}

/** TU-Film lists the whole semester on a page whose path changes each semester; the homepage navigation links it. */
async function fetchTuFilmProgram(fetcher: HttpFetcher): Promise<HttpResult<string>> {
  const home = await fetcher.getText(TUFILM_URL);
  if (!home.ok) return home;
  const programPath = findTuFilmProgramPath(home.data);
  if (!programPath) return { ok: false, error: 'The TU-Film homepage links no semester program' };
  return fetcher.getText(new URL(programPath, TUFILM_URL).href);
}

async function syncCinema(
  db: Database.Database,
  fetcher: HttpFetcher,
  nowIso: string
): Promise<{ ok: boolean; itemCount: number; error: string | null }> {
  const [ukinoRes, tuRes, hmRes] = await Promise.all([
    fetcher.getText(UKINO_URL),
    fetchTuFilmProgram(fetcher),
    fetcher.getText(HMKINO_URL),
  ]);
  if (!ukinoRes.ok && !tuRes.ok && !hmRes.ok) {
    const err = `${ukinoRes.error}; ${tuRes.error}; ${hmRes.error}`;
    recordSyncFailure(db, 'cinema', err, nowIso);
    return { ok: false, itemCount: 0, error: err };
  }
  const screenings = [
    ...(ukinoRes.ok ? parseUkinoHtml(ukinoRes.data) : []),
    ...(tuRes.ok ? parseTuFilmProgramHtml(tuRes.data) : []),
    ...(hmRes.ok ? parseHmKinoHtml(hmRes.data) : []),
  ];
  saveCinemaScreenings(db, screenings, nowIso);
  recordSyncSuccess(db, 'cinema', screenings.length, nowIso);
  return { ok: true, itemCount: screenings.length, error: null };
}

async function syncSports(
  db: Database.Database,
  fetcher: HttpFetcher,
  translator: TextTranslator,
  nowIso: string
): Promise<{ ok: boolean; itemCount: number; error: string | null }> {
  const pageRes = await fetcher.getText(ZHS_PAGE_URL);
  if (!pageRes.ok) {
    recordSyncFailure(db, 'sports', pageRes.error, nowIso);
    return { ok: false, itemCount: 0, error: pageRes.error };
  }
  const token = extractZhsMeilisearchToken(pageRes.data);
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const searchRes = await fetcher.postJson(ZHS_SEARCH_URL, { queries: [{ indexUid: 'public_offers_DE_de', q: '', limit: 1000 }] }, headers);
  if (!searchRes.ok) {
    recordSyncFailure(db, 'sports', searchRes.error, nowIso);
    return { ok: false, itemCount: 0, error: searchRes.error };
  }
  const courses = parseZhsMultiSearchResponse(searchRes.data);
  const texts = courses.flatMap((course) => (course.summary ? [course.title, course.summary] : [course.title]));
  const translated = await translator.translateDeToEn(texts, nowIso);
  for (const course of courses) {
    course.titleEn = translated.get(normalizeTranslatableText(course.title)) ?? null;
    course.summaryEn = course.summary ? (translated.get(normalizeTranslatableText(course.summary)) ?? null) : null;
  }
  saveSportCourses(db, courses, nowIso);
  recordSyncSuccess(db, 'sports', courses.length, nowIso);
  return { ok: true, itemCount: courses.length, error: null };
}

async function enrichNewsMedia(batch: ReturnType<typeof parseLmuNewsResponse>, fetcher: HttpFetcher): Promise<void> {
  if (batch.imageIds.length === 0) return;
  const mediaParams = new URLSearchParams({
    pagesize: '50',
    page: '1',
    filter: JSON.stringify({ $or: batch.imageIds.map((id) => ({ _id: id })) }),
  });
  const mediaRes = await fetcher.getJson(`${LMU_MEDIA_URL}?${mediaParams.toString()}`);
  if (!mediaRes.ok) return;
  const urls = parseLmuMediaResponse(mediaRes.data);
  for (const [mediaId, url] of urls) {
    const idx = batch.articleIndexByImageId.get(mediaId);
    const article = idx !== undefined ? batch.articles[idx] : undefined;
    if (article) article.imageUrl = url;
  }
}

async function syncNews(
  db: Database.Database,
  fetcher: HttpFetcher,
  translator: TextTranslator,
  nowIso: string
): Promise<{ ok: boolean; itemCount: number; error: string | null }> {
  const params = new URLSearchParams({
    rep: 'hal',
    count: 'true',
    hal: 'f',
    page: '1',
    pagesize: '25',
    sort: JSON.stringify({ 'formData.tt_date': -1 }),
  });
  params.append('filter', JSON.stringify({ schema: 'Newsroom' }));
  params.append('filter', JSON.stringify({ entityType: 'news', 'locale.identifier': 'DE' }));

  const res = await fetcher.getJson(`${LMU_NEWS_URL}?${params.toString()}`);
  if (!res.ok) {
    recordSyncFailure(db, 'news', res.error, nowIso);
    return { ok: false, itemCount: 0, error: res.error };
  }

  const batch = parseLmuNewsResponse(res.data);
  await enrichNewsMedia(batch, fetcher);

  const newsTexts = batch.articles.flatMap((article) => (article.teaser ? [article.title, article.teaser] : [article.title]));
  const translated = await translator.translateDeToEn(newsTexts, nowIso);
  for (const article of batch.articles) {
    article.titleEn = translated.get(normalizeTranslatableText(article.title)) ?? null;
    article.teaserEn = article.teaser ? (translated.get(normalizeTranslatableText(article.teaser)) ?? null) : null;
  }

  saveNewsArticles(db, batch.articles, nowIso);
  recordSyncSuccess(db, 'news', batch.articles.length, nowIso);
  return { ok: true, itemCount: batch.articles.length, error: null };
}

/** Creates the SyncService that orchestrates periodic and manual refreshes of all five upstream feeds. */
export function createSyncService(options: SyncServiceOptions): SyncService {
  const catalogStore = options.catalogStore ?? createCatalogStore();
  let timer: ReturnType<typeof setInterval> | null = null;
  let running: Promise<Record<SyncSourceName, { ok: boolean; itemCount: number; error: string | null }>> | null = null;
  // One run per source at a time: a translated run may take 30 minutes and more, and a second run of the same source
  // (the timer, startup or the admin route) would send the same untranslated texts to the LLM quota again.
  const sourceRuns = new Map<SyncSourceName, Promise<{ ok: boolean; itemCount: number; error: string | null }>>();

  function refreshSource(source: SyncSourceName) {
    const inFlight = sourceRuns.get(source);
    if (inFlight) return inFlight;
    const run = runSource(source).finally(() => {
      sourceRuns.delete(source);
    });
    sourceRuns.set(source, run);
    return run;
  }

  async function runSource(source: SyncSourceName) {
    const nowIso = new Date().toISOString();
    const catalog = catalogStore.get();
    switch (source) {
      case 'mensa':
        return syncMensa(options.db, options.fetcher, options.translator, catalog.canteens, nowIso);
      case 'libraries':
        return syncLibraries(options.db, options.fetcher, options.translator, catalog.libraries, nowIso);
      case 'cinema':
        return syncCinema(options.db, options.fetcher, nowIso);
      case 'sports':
        return syncSports(options.db, options.fetcher, options.translator, nowIso);
      case 'news':
        return syncNews(options.db, options.fetcher, options.translator, nowIso);
    }
  }

  async function refreshAll() {
    if (running) return running;
    running = (async () => {
      const [mensa, libraries, cinema, sports, news] = await Promise.all([
        refreshSource('mensa'),
        refreshSource('libraries'),
        refreshSource('cinema'),
        refreshSource('sports'),
        refreshSource('news'),
      ]);
      return { mensa, libraries, cinema, sports, news };
    })().finally(() => {
      running = null;
    });
    return running;
  }

  return {
    refreshSource,
    refreshAll,
    start() {
      if (options.fetchOnStartup) {
        void refreshAll();
      }
      if (options.refreshIntervalMinutes > 0 && timer === null) {
        timer = setInterval(() => {
          void refreshAll();
        }, options.refreshIntervalMinutes * 60_000);
        timer.unref();
      }
    },
    stop() {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    },
  };
}
