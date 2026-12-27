/**
 * Periodic and on-demand upstream sync service for Mensa menus (31 active STWM locations),
 * UB Libraries, Campus Cinemas (U-Kino, TU-Film, HM Kino), ZHS Sports, and LMU News.
 * Uses HTTP ETag/body-hash caching and SQLite-cached deduplicated DE->EN translations.
 */
import type Database from 'better-sqlite3';
import { isoDateInBerlin, type Canteen, type DailyMenu, type Library, type SyncSourceName } from '@wandelgang/shared';
import { createCatalogStore, type CatalogStore } from '../catalog/catalogLoader.ts';
import {
  getAllCanteenMenus,
  getAllLibraries,
  getAllNewsArticles,
  getAllSportCourses,
  recordSyncFailure,
  recordSyncSuccess,
  saveCanteenMenus,
  saveLibraries,
  saveNewsArticles,
  saveSportCourses,
} from '../db/cacheRepo.ts';
import { getHttpCacheEntry, hashResponseBody, normalizeTranslatableText, saveHttpCacheEntry } from '../db/translationCacheRepo.ts';
import {
  fitsParser,
  holdsOversizedDescription,
  isBrokenNewsAnswer,
  isBrokenSportsAnswer,
  logLargestPage,
  NO_ENTRIES,
  PAGE_TOO_LARGE,
} from './answerChecks.ts';
import { syncCinema } from './cinemaSync.ts';
import { createFeedTranslations, type FeedTranslations } from './feedTranslations.ts';
import type { HttpFetcher } from './httpClient.ts';
import { readPage } from './pageTime.ts';
import { extractZhsMeilisearchToken } from './sportsParser.ts';
import { parseLmuMediaResponse, parseLmuNewsResponse } from './newsParser.ts';
import type { TextTranslator } from './translator.ts';

const STUDENTENWERK_URL = 'https://www.studierendenwerk-muenchen-oberbayern.de/gastronomie/speiseplan/speiseplan_{id}_-de.html';
const UB_HOURS_URL = 'https://www.ub.lmu.de/de/standorte/regulaere-oeffnungszeiten.html';
const ZHS_PAGE_URL = 'https://kurse.zhs-muenchen.de/de/muenchen';
const ZHS_SEARCH_URL = 'https://kurse.zhs-muenchen.de/services/search/multi-search';
const LMU_NEWS_URL = 'https://www.lmu.de/api/caas/30lmu.release.content/';
const LMU_MEDIA_URL = 'https://www.lmu.de/api/caas/00mm.release.content/';

/** Bump when a parser's output changes so unchanged upstream bodies are re-parsed once. */
// 3: Mensa titles and categories are normalized (textNormalizer.ts), so unchanged pages are parsed once more
// 4: a closed day on a Mensa page is a closed day with its reason, not a dish (closedDays.ts in the shared package)
const SYNC_PARSER_VERSION = 4;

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

/** Records a failed run; the source's stored data stays as it is. */
function failRun(db: Database.Database, source: SyncSourceName, error: string, nowIso: string) {
  recordSyncFailure(db, source, error, nowIso);
  return { ok: false, itemCount: 0, error };
}

/**
 * A changed page comes with `markSeen`, which writes its http_cache entry. The caller calls it only once the page's data
 * is stored: marked earlier, a restart or a failed write left the next run with "unchanged" and the new data never came.
 */
async function fetchConditionalIfChanged(
  db: Database.Database,
  fetcher: HttpFetcher,
  source: SyncSourceName,
  url: string,
  nowIso: string,
  parserVersion = SYNC_PARSER_VERSION
): Promise<{ state: 'changed'; body: string; markSeen: () => void } | { state: 'unchanged' } | { state: 'error'; error: string }> {
  const prev = getHttpCacheEntry(db, url);
  const versionChanged = prev?.parserVersion !== parserVersion;
  const res = await fetcher.getTextConditional(url, {
    etag: versionChanged ? null : (prev?.etag ?? null),
    lastModified: versionChanged ? null : (prev?.lastModified ?? null),
  });
  if (!res.ok) return { state: 'error', error: res.error };
  if (res.status === 'not_modified') return { state: 'unchanged' };
  if (!fitsParser(res.data, source)) return { state: 'error', error: PAGE_TOO_LARGE };

  const bodyHash = hashResponseBody(res.data);
  const markSeen = () => {
    saveHttpCacheEntry(db, { url, etag: res.etag, lastModified: res.lastModified, bodyHash, checkedAt: nowIso, parserVersion });
  };
  if (!versionChanged && prev?.bodyHash === bodyHash) {
    markSeen();
    return { state: 'unchanged' };
  }
  return { state: 'changed', body: res.data, markSeen };
}

/** One canteen's page: new menus, no change, a fetch that failed, or a page that may not replace the stored menus. */
async function readCanteenPage(
  db: Database.Database,
  fetcher: HttpFetcher,
  canteenId: string,
  urlId: number,
  stored: readonly DailyMenu[],
  nowIso: string
): Promise<
  | { kind: 'fresh'; canteenId: string; menus: DailyMenu[]; markSeen: () => void }
  | { kind: 'unchanged' }
  | { kind: 'unreachable' | 'rejected'; error: string }
> {
  const url = STUDENTENWERK_URL.replace('{id}', String(urlId));
  const outcome = await fetchConditionalIfChanged(db, fetcher, 'mensa', url, nowIso);
  if (outcome.state === 'error') return { kind: outcome.error === PAGE_TOO_LARGE ? 'rejected' : 'unreachable', error: outcome.error };
  if (outcome.state === 'unchanged') return { kind: 'unchanged' };
  const todayIso = isoDateInBerlin(new Date(nowIso));
  const read = await readPage('mensa', { html: outcome.body, canteenId, stored, todayIso });
  if (!read.ok) return { kind: 'rejected', error: read.error };
  if (read.value.broken) return { kind: 'rejected', error: NO_ENTRIES };
  return { kind: 'fresh', canteenId, menus: read.value.menus, markSeen: outcome.markSeen };
}

async function syncMensa(
  db: Database.Database,
  fetcher: HttpFetcher,
  translations: FeedTranslations,
  canteens: readonly Canteen[],
  nowIso: string
): Promise<{ ok: boolean; itemCount: number; error: string | null }> {
  const stored = getAllCanteenMenus(db);
  const pages = await Promise.all(
    canteens.flatMap(({ id, urlId }) => (urlId === null ? [] : [readCanteenPage(db, fetcher, id, urlId, stored.get(id) ?? [], nowIso)]))
  );
  const fresh = pages.flatMap((page) => (page.kind === 'fresh' ? [page] : []));

  const freshMenus = fresh.flatMap((page) => page.menus);
  translations.fillCachedMenus(freshMenus, nowIso);
  for (const page of fresh) saveCanteenMenus(db, page.canteenId, page.menus, nowIso);
  for (const page of fresh) page.markSeen();
  // Also without a new page: an earlier translation may have failed or been cut off by a restart
  translations.translateStored('mensa');

  // One rejected page fails the run; fetch errors do so only when no page at all arrived
  const reached = pages.some((page) => page.kind === 'fresh' || page.kind === 'unchanged');
  const failed =
    pages.find((page) => page.kind === 'rejected') ?? (reached ? undefined : pages.find((page) => page.kind === 'unreachable'));
  if (failed && 'error' in failed) return failRun(db, 'mensa', failed.error, nowIso);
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
  translations: FeedTranslations,
  baselineLibraries: readonly Library[],
  nowIso: string
): Promise<{ ok: boolean; itemCount: number; error: string | null }> {
  const outcome = await fetchConditionalIfChanged(db, fetcher, 'libraries', UB_HOURS_URL, nowIso);
  if (outcome.state === 'error') return failRun(db, 'libraries', outcome.error, nowIso);
  if (outcome.state === 'unchanged') {
    const existing = db.prepare('SELECT COUNT(*) AS cnt FROM libraries').get() as { cnt: number };
    recordSyncSuccess(db, 'libraries', existing.cnt, nowIso);
    translations.translateStored('libraries');
    return { ok: true, itemCount: existing.cnt, error: null };
  }
  const read = await readPage('libraries', { html: outcome.body, baselineLibraries });
  if (!read.ok) return failRun(db, 'libraries', read.error, nowIso);
  const { broken, libraries } = read.value;
  if (broken && getAllLibraries(db).length > 0) return failRun(db, 'libraries', NO_ENTRIES, nowIso);
  translations.fillCachedLibraries(libraries, nowIso);
  saveLibraries(db, libraries, nowIso);
  outcome.markSeen();
  recordSyncSuccess(db, 'libraries', libraries.length, nowIso);
  translations.translateStored('libraries');
  return { ok: true, itemCount: libraries.length, error: null };
}

async function syncSports(
  db: Database.Database,
  fetcher: HttpFetcher,
  translator: TextTranslator,
  nowIso: string
): Promise<{ ok: boolean; itemCount: number; error: string | null }> {
  const pageRes = await fetcher.getText(ZHS_PAGE_URL);
  if (!pageRes.ok) return failRun(db, 'sports', pageRes.error, nowIso);
  const token = extractZhsMeilisearchToken(pageRes.data);
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const searchRes = await fetcher.postJson(ZHS_SEARCH_URL, { queries: [{ indexUid: 'public_offers_DE_de', q: '', limit: 1000 }] }, headers);
  if (!searchRes.ok) return failRun(db, 'sports', searchRes.error, nowIso);
  if (holdsOversizedDescription(searchRes.data)) return failRun(db, 'sports', PAGE_TOO_LARGE, nowIso);
  const read = await readPage('sports', { payload: searchRes.data });
  if (!read.ok) return failRun(db, 'sports', read.error, nowIso);
  const courses = read.value;
  if (courses.length === 0 && isBrokenSportsAnswer(searchRes.data) && getAllSportCourses(db).length > 0) {
    return failRun(db, 'sports', NO_ENTRIES, nowIso);
  }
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
  if (!res.ok) return failRun(db, 'news', res.error, nowIso);

  const batch = parseLmuNewsResponse(res.data);
  if (batch.articles.length === 0 && isBrokenNewsAnswer(res.data) && getAllNewsArticles(db).length > 0) {
    return failRun(db, 'news', NO_ENTRIES, nowIso);
  }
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

/**
 * A source's run threw: a page or a value no parser expected, or a database write that failed. It is recorded like an
 * upstream error and logged, so the other sources and the server go on; left to reject, it would end the Node process.
 */
function recordBrokenRun(db: Database.Database, source: SyncSourceName, err: unknown, nowIso: string) {
  const error = err instanceof Error ? err.message : String(err);
  console.error(`Sync of ${source} failed:`, err);
  try {
    recordSyncFailure(db, source, error, nowIso);
  } catch (writeError) {
    // The database takes no writes (a full disk): the log is what is left, and the next run tries again
    console.error(`The failed sync of ${source} could not be recorded:`, writeError);
  }
  return { ok: false, itemCount: 0, error };
}

/** Creates the SyncService that orchestrates periodic and manual refreshes of all five upstream feeds. */
export function createSyncService(options: SyncServiceOptions): SyncService {
  const catalogStore = options.catalogStore ?? createCatalogStore();
  let timer: ReturnType<typeof setInterval> | null = null;
  const translations = createFeedTranslations(options.db, options.translator);
  // One run per source at a time: a sports or news run waits for its translation, which may take 30 minutes and more,
  // and a second run of the same source (the timer, startup or the admin route) would send the same untranslated texts
  // to the LLM quota again. Mensa and libraries translate outside their runs (feedTranslations.ts).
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
    try {
      return await syncSource(source, nowIso);
    } catch (err) {
      return recordBrokenRun(options.db, source, err, nowIso);
    } finally {
      logLargestPage(source);
    }
  }

  async function syncSource(source: SyncSourceName, nowIso: string) {
    const catalog = catalogStore.get();
    switch (source) {
      case 'mensa':
        return syncMensa(options.db, options.fetcher, translations, catalog.canteens, nowIso);
      case 'libraries':
        return syncLibraries(options.db, options.fetcher, translations, catalog.libraries, nowIso);
      case 'cinema':
        return syncCinema(options.db, options.fetcher, nowIso);
      case 'sports':
        return syncSports(options.db, options.fetcher, options.translator, nowIso);
      case 'news':
        return syncNews(options.db, options.fetcher, options.translator, nowIso);
    }
  }

  /**
   * Starts every source that is not running yet and waits for all five. There is no guard around the five together: one
   * that is slow or hangs would hold the others back at every later tick.
   */
  async function refreshAll() {
    const [mensa, libraries, cinema, sports, news] = await Promise.all([
      refreshSource('mensa'),
      refreshSource('libraries'),
      refreshSource('cinema'),
      refreshSource('sports'),
      refreshSource('news'),
    ]);
    return { mensa, libraries, cinema, sports, news };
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
