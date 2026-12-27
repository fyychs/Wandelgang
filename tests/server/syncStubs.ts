/** Stub upstreams for the refresh tests: one healthy page or answer per source, nothing on the network. */
import type Database from 'better-sqlite3';
import { createCatalogStore, type CatalogStore } from '../../packages/server/src/catalog/catalogLoader.ts';
import type { HttpFetcher } from '../../packages/server/src/fetchers/httpClient.ts';
import { createSyncService, type SyncServiceOptions } from '../../packages/server/src/fetchers/syncService.ts';
import { createCachedTranslator, type TextTranslator } from '../../packages/server/src/fetchers/translator.ts';

export const mensaPage = (...titles: string[]) =>
  `<div class="c-schedule"><div class="c-schedule__item"><strong>30.12.2099</strong><ul>${titles
    .map((title) => `<li class="c-menu-dish-list__item"><p class="c-menu-dish__title">${title}</p></li>`)
    .join('')}</ul></div></div>`;
export const hoursPage = (hours: string, name = 'Fachbibliothek Historicum') => `<table><tr><td>${name}</td><td>${hours}</td></tr></table>`;
export const ukinoPage = (...entries: string[]) =>
  `<div id="primary"><ul>${entries.map((entry) => `<li>${entry}</li>`).join('')}</ul></div>`;
export const TU_HOME = '<nav><a href="/program/ss2099/">Programm</a></nav>';
export const tuPage = (title: string) =>
  `<table><tr><td class="place">MUC</td><td class="date">04. 12. '99</td><td class="title"><a href="/program/ss2099/1/">${title}</a></td></tr></table>`;
export const hmPage = (title: string, date = '13.01.99') =>
  `<div class="film-showcase" data-sid="1"><div class="text_container"><h1>${title}</h1></div>
   <span class="film-info-text datum">${date}</span></div>`;

/** Unclosed <div> tags cost node-html-parser quadratic time: these, within the size limits, hold a thread for 6 s and more. */
export const SLOW_TO_PARSE = '<div>x'.repeat(29_900);

export const sportsAnswer = (...titles: string[]) => ({ results: [{ hits: titles.map((title, id) => ({ id, title })) }] });
export const newsDoc = (identifier: string, title: string, over: { route?: string; date?: string } = {}) => ({
  fsType: 'Dataset',
  schema: 'Newsroom',
  identifier,
  route: over.route ?? `/de/newsroom/${identifier}.html`,
  formData: { tt_title: { value: title }, tt_date: { value: over.date ?? '2026-12-20T08:00:00.000Z' } },
});
export const newsAnswer = (...docs: unknown[]) => ({ _embedded: { 'rh:doc': docs } });

/** What the stubbed upstreams answer; a test changes a field between two runs. */
export interface Upstreams {
  mensa: string;
  hours: string;
  ukino: string | null;
  tuHome: string;
  tuProgram: string | null;
  hm: string | null;
  sports: unknown;
  news: unknown;
}

export const healthyUpstreams = (): Upstreams => ({
  mensa: mensaPage('Linsen'),
  hours: hoursPage('Montag – Freitag 8 – 21 Uhr'),
  ukino: ukinoPage('12.01.99: Film A'),
  tuHome: TU_HOME,
  tuProgram: tuPage('Dune'),
  hm: hmPage('Film B'),
  sports: sportsAnswer('Yoga'),
  news: newsAnswer(newsDoc('a', 'Eins')),
});

/** Serves the upstreams as they are at the moment of the request; a null page is a site that is down. */
export function stubFetcher(upstreams: Upstreams): HttpFetcher {
  const text = (data: string | null) => (data === null ? { ok: false as const, error: 'HTTP 503' } : { ok: true as const, data });
  return {
    getText: async (url) => {
      if (url.includes('u-kino')) return text(upstreams.ukino);
      if (url.includes('unifilm')) return text(upstreams.hm);
      if (url.includes('/program/')) return text(upstreams.tuProgram);
      return text(url.includes('tu-film') ? upstreams.tuHome : '');
    },
    getTextConditional: async (url) => ({
      ok: true,
      status: 'ok',
      data: url.includes('ub.lmu.de') ? upstreams.hours : upstreams.mensa,
      etag: null,
      lastModified: null,
    }),
    getJson: async () => ({ ok: true, data: upstreams.news }),
    postJson: async () => ({ ok: true, data: upstreams.sports }),
    postText: async () => ({ ok: false, error: 'unused' }),
  };
}

/** Like stubFetcher, from a server that knows If-None-Match when `etag` is set: it answers 304 to its own ETag. */
export function conditionalFetcher(upstreams: Upstreams, etag: string | null): HttpFetcher {
  const fetcher = stubFetcher(upstreams);
  return {
    ...fetcher,
    getTextConditional: async (url, options) => {
      if (etag !== null && options?.etag === etag) return { ok: true, status: 'not_modified' };
      const page = await fetcher.getTextConditional(url);
      return page.ok && page.status === 'ok' ? { ...page, etag } : page;
    },
  };
}

/** A translation that never answers: the process stops while it is pending. */
export const hangingTranslator: TextTranslator = {
  configuredModel: null,
  lookupCached: () => new Map(),
  translateDeToEn: () => new Promise(() => {}),
};
export const pause = () => new Promise((resolve) => setTimeout(resolve, 100));

/** The bundled catalog with a single canteen, so a run fetches one menu page. */
export function oneCanteenCatalog(): CatalogStore {
  const store = createCatalogStore();
  const canteens = store.get().canteens.filter((canteen) => canteen.urlId !== null);
  return { ...store, get: () => ({ ...store.get(), canteens: canteens.slice(0, 1) }) };
}

export function syncServiceFor(db: Database.Database, upstreams: Upstreams, over: Partial<SyncServiceOptions> = {}) {
  return createSyncService({
    db,
    fetcher: stubFetcher(upstreams),
    translator: createCachedTranslator(db),
    catalogStore: oneCanteenCatalog(),
    refreshIntervalMinutes: 0,
    fetchOnStartup: false,
    ...over,
  });
}
