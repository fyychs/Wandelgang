/**
 * The English of the canteen menus and the library notes (ADR 0003). A model takes minutes for a changed page, so the
 * German never waits for it: a page is stored with the English that needs no request, and the rest is asked for outside
 * the refresh run and added to the rows as they are stored by then. The stored rows that lack English are the list of
 * what is left to do, so a failed request or a restart is made up by the next run, also when its page has not changed.
 */
import type Database from 'better-sqlite3';
import type { DailyMenu, Library } from '@wandelgang/shared';
import { getAllCanteenMenus, getAllLibraries, updateStoredLibrary, updateStoredMenu } from '../db/cacheRepo.ts';
import { normalizeTranslatableText } from '../db/translationCacheRepo.ts';
import type { TextTranslator } from './translator.ts';

type TranslatedFeed = 'mensa' | 'libraries';
type English = ReadonlyMap<string, string>;

/** The German texts of these menus that have no English yet: dishes, and the reason of a closed day. */
function missingDishTexts(menus: readonly DailyMenu[]): string[] {
  return menus.flatMap((menu) => [
    ...(menu.closed && !menu.closed.reasonEn ? [menu.closed.reason] : []),
    ...menu.dishes.flatMap((dish) => [
      ...(dish.titleEn ? [] : [dish.title]),
      ...(dish.category && !dish.categoryEn ? [dish.category] : []),
    ]),
  ]);
}

/** Adds the English a day lacks and `english` holds for its German; true when it added any. */
function addDishEnglish(menu: DailyMenu, english: English): boolean {
  let added = false;
  if (menu.closed && !menu.closed.reasonEn) {
    const reason = english.get(normalizeTranslatableText(menu.closed.reason));
    if (reason) menu.closed.reasonEn = reason;
    added ||= Boolean(reason);
  }
  for (const dish of menu.dishes) {
    const title = dish.titleEn ? undefined : english.get(normalizeTranslatableText(dish.title));
    const category = dish.categoryEn ? undefined : english.get(normalizeTranslatableText(dish.category));
    if (title) dish.titleEn = title;
    if (category) dish.categoryEn = category;
    added ||= Boolean(title ?? category);
  }
  return added;
}

function missingNoteTexts(libraries: readonly Library[]): string[] {
  return libraries.flatMap((library) => (library.note && !library.noteEn ? [library.note] : []));
}

/** As addDishEnglish, for a library's note. */
function addNoteEnglish(library: Library, english: English): boolean {
  if (!library.note || library.noteEn) return false;
  const note = english.get(normalizeTranslatableText(library.note));
  if (note) library.noteEn = note;
  return Boolean(note);
}

/** What the stored rows of a feed lack, and how to add it to them. `add` reads the rows again: they may be newer. */
const FEEDS: Record<
  TranslatedFeed,
  { missing: (db: Database.Database) => string[]; add: (db: Database.Database, english: English) => void }
> = {
  mensa: {
    missing: (db) => missingDishTexts([...getAllCanteenMenus(db).values()].flat()),
    add: (db, english) => {
      for (const [canteenId, menus] of getAllCanteenMenus(db)) {
        for (const menu of menus) if (addDishEnglish(menu, english)) updateStoredMenu(db, canteenId, menu);
      }
    },
  },
  libraries: {
    missing: (db) => missingNoteTexts(getAllLibraries(db)),
    add: (db, english) => {
      for (const library of getAllLibraries(db)) if (addNoteEnglish(library, english)) updateStoredLibrary(db, library);
    },
  },
};

export interface FeedTranslations {
  /** Fills parsed menus with the English already at hand, before they are stored. Sends no request. */
  fillCachedMenus(menus: readonly DailyMenu[], nowIso: string): void;
  /** As fillCachedMenus, for parsed libraries. */
  fillCachedLibraries(libraries: readonly Library[], nowIso: string): void;
  /** Asks for the English the stored rows of a feed lack. Returns at once; the rows get it when the answer is there. */
  translateStored(feed: TranslatedFeed): void;
}

export function createFeedTranslations(db: Database.Database, translator: TextTranslator): FeedTranslations {
  // One pass at a time per feed, so that no text is on its way twice. A call during a pass asks for one more after it,
  // which finds what a newer page brought; however many calls came in, one pass covers them.
  const running = new Set<TranslatedFeed>();
  const wanted = new Set<TranslatedFeed>();

  async function translate(feed: TranslatedFeed): Promise<void> {
    const missing = FEEDS[feed].missing(db);
    if (missing.length === 0) return;
    const english = await translator.translateDeToEn(missing, new Date().toISOString());
    db.transaction(() => FEEDS[feed].add(db, english))();
  }

  async function drain(feed: TranslatedFeed): Promise<void> {
    running.add(feed);
    while (wanted.delete(feed)) {
      try {
        await translate(feed);
      } catch (err) {
        // The top of this background work (S39). The German is stored and the run keeps its status; what is still
        // missing is asked for again at the next run
        console.error(`Translation for ${feed} failed:`, err);
      }
    }
    running.delete(feed);
  }

  return {
    fillCachedMenus(menus, nowIso) {
      const english = translator.lookupCached(missingDishTexts(menus), nowIso);
      for (const menu of menus) addDishEnglish(menu, english);
    },
    fillCachedLibraries(libraries, nowIso) {
      const english = translator.lookupCached(missingNoteTexts(libraries), nowIso);
      for (const library of libraries) addNoteEnglish(library, english);
    },
    translateStored(feed) {
      wanted.add(feed);
      if (!running.has(feed)) void drain(feed);
    },
  };
}
