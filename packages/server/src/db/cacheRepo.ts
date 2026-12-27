/**
 * SQLite cache repository for upstream campus feeds (Mensa menus, libraries, cinema, sports, news),
 * upcoming Mensa dish lookups, and per-source sync telemetry.
 */
import type Database from 'better-sqlite3';
import {
  CinemaScreeningSchema,
  closedDayOf,
  DailyMenuSchema,
  LibrarySchema,
  NewsArticleSchema,
  normalizeCompactSearchText,
  normalizeSearchText,
  SportCourseSchema,
  SyncSourceNameSchema,
  type Canteen,
  type CinemaScreening,
  type DailyMenu,
  type Library,
  type NewsArticle,
  type SportCourse,
  type SyncSourceName,
  type SyncSourceStatus,
  type UpcomingDishOccurrence,
} from '@wandelgang/shared';

interface PayloadRow {
  payload_json: string;
}

interface MenuRow {
  canteen_id: string;
  menu_date: string;
  dishes_json: string;
  closed_json: string | null;
}

function closedJson(menu: DailyMenu): string | null {
  return menu.closed ? JSON.stringify(menu.closed) : null;
}

function parseMenuRow(row: MenuRow): DailyMenu | null {
  const parsed = DailyMenuSchema.safeParse({
    date: row.menu_date,
    dishes: JSON.parse(row.dishes_json) as unknown,
    closed: row.closed_json === null ? null : (JSON.parse(row.closed_json) as unknown),
  });
  return parsed.success ? parsed.data : null;
}

/** Replaces cached menus for a single canteen inside one atomic transaction. */
export function saveCanteenMenus(db: Database.Database, canteenId: string, menus: readonly DailyMenu[], updatedAt: string): void {
  const clear = db.prepare('DELETE FROM mensa_menus WHERE canteen_id = ?');
  const insert = db.prepare('INSERT INTO mensa_menus (canteen_id, menu_date, dishes_json, closed_json, updated_at) VALUES (?, ?, ?, ?, ?)');
  const tx = db.transaction(() => {
    clear.run(canteenId);
    for (const menu of menus) {
      insert.run(canteenId, menu.date, JSON.stringify(menu.dishes), closedJson(menu), updatedAt);
    }
  });
  tx();
}

/** Reads all cached menus grouped by canteenId, ordered chronologically by date. */
export function getAllCanteenMenus(db: Database.Database): Map<string, DailyMenu[]> {
  const rows = db
    .prepare('SELECT canteen_id, menu_date, dishes_json, closed_json FROM mensa_menus ORDER BY canteen_id ASC, menu_date ASC')
    .all() as MenuRow[];

  const result = new Map<string, DailyMenu[]>();
  for (const row of rows) {
    const menu = parseMenuRow(row);
    if (!menu) continue;
    const list = result.get(row.canteen_id) ?? [];
    list.push(menu);
    result.set(row.canteen_id, list);
  }
  return result;
}

/**
 * Rewrites one stored day, for English added after the day was stored. updated_at keeps saying when the page was
 * stored.
 */
export function updateStoredMenu(db: Database.Database, canteenId: string, menu: DailyMenu): void {
  db.prepare('UPDATE mensa_menus SET dishes_json = ?, closed_json = ? WHERE canteen_id = ? AND menu_date = ?').run(
    JSON.stringify(menu.dishes),
    closedJson(menu),
    canteenId,
    menu.date
  );
}

/**
 * A closed day stored before 0.1.31 is a row whose dishes are all the page's placeholder. It becomes a closed day when
 * the database opens, so that it comes out right also while the page is unchanged or out of reach.
 */
export function markStoredClosedDays(db: Database.Database): void {
  const convert = db.transaction(() => {
    for (const [canteenId, menus] of getAllCanteenMenus(db)) {
      for (const menu of menus) {
        const day = closedDayOf(menu);
        if (day !== menu) updateStoredMenu(db, canteenId, day);
      }
    }
  });
  convert();
}

function matchesDishQuery(title: string, titleEn: string | null, normQ: string, compactQ: string): boolean {
  if (normalizeSearchText(title).includes(normQ)) return true;
  if (compactQ.length > 0 && normalizeCompactSearchText(title).includes(compactQ)) return true;
  if (titleEn && normalizeSearchText(titleEn).includes(normQ)) return true;
  if (titleEn && compactQ.length > 0 && normalizeCompactSearchText(titleEn).includes(compactQ)) return true;
  return false;
}

/** Searches cached upcoming Mensa menus across all canteens for matching dishes starting at fromDateIso. */
export function getUpcomingDishDates(
  db: Database.Database,
  rawQuery: string,
  canteens: readonly Canteen[],
  fromDateIso: string,
  limit = 25
): UpcomingDishOccurrence[] {
  const normQ = normalizeSearchText(rawQuery);
  if (normQ.length === 0) return [];
  const compactQ = normalizeCompactSearchText(rawQuery);
  const canteenNameById = new Map(canteens.map((c) => [c.id, c.name]));

  const rows = db
    .prepare('SELECT canteen_id, menu_date, dishes_json FROM mensa_menus WHERE menu_date >= ? ORDER BY menu_date ASC, canteen_id ASC')
    .all(fromDateIso) as { canteen_id: string; menu_date: string; dishes_json: string }[];

  const matches: UpcomingDishOccurrence[] = [];
  for (const row of rows) {
    const parsed = DailyMenuSchema.safeParse({ date: row.menu_date, dishes: JSON.parse(row.dishes_json) as unknown });
    if (!parsed.success) continue;
    const canteenName = canteenNameById.get(row.canteen_id) ?? row.canteen_id;
    for (const dish of parsed.data.dishes) {
      if (!matchesDishQuery(dish.title, dish.titleEn, normQ, compactQ)) continue;
      matches.push({
        canteenId: row.canteen_id,
        canteenName,
        date: parsed.data.date,
        title: dish.title,
        titleEn: dish.titleEn,
        prices: dish.prices,
      });
      if (matches.length >= limit) return matches;
    }
  }
  return matches;
}

/** Replaces cached libraries with the latest refreshed snapshot. */
export function saveLibraries(db: Database.Database, libraries: readonly Library[], updatedAt: string): void {
  const clear = db.prepare('DELETE FROM libraries');
  const insert = db.prepare('INSERT INTO libraries (id, payload_json, updated_at) VALUES (?, ?, ?)');
  const tx = db.transaction(() => {
    clear.run();
    for (const lib of libraries) {
      insert.run(lib.id, JSON.stringify(lib), updatedAt);
    }
  });
  tx();
}

/** Loads all cached libraries validated through LibrarySchema. */
export function getAllLibraries(db: Database.Database): Library[] {
  const rows = db.prepare('SELECT payload_json FROM libraries ORDER BY id ASC').all() as PayloadRow[];
  const items: Library[] = [];
  for (const row of rows) {
    const parsed = LibrarySchema.safeParse(JSON.parse(row.payload_json) as unknown);
    if (parsed.success) items.push(parsed.data);
  }
  return items;
}

/** Rewrites one stored library, as updateStoredMenu does for a day's menu. */
export function updateStoredLibrary(db: Database.Database, library: Library): void {
  db.prepare('UPDATE libraries SET payload_json = ? WHERE id = ?').run(JSON.stringify(library), library.id);
}

/** Replaces cached campus cinema screenings. */
export function saveCinemaScreenings(db: Database.Database, screenings: readonly CinemaScreening[], updatedAt: string): void {
  const clear = db.prepare('DELETE FROM cinema_screenings');
  const insert = db.prepare('INSERT INTO cinema_screenings (id, screening_date, payload_json, updated_at) VALUES (?, ?, ?, ?)');
  const tx = db.transaction(() => {
    clear.run();
    for (const item of screenings) {
      insert.run(item.id, item.date, JSON.stringify(item), updatedAt);
    }
  });
  tx();
}

/** Loads all cached cinema screenings sorted chronologically. */
export function getAllCinemaScreenings(db: Database.Database): CinemaScreening[] {
  const rows = db.prepare('SELECT payload_json FROM cinema_screenings ORDER BY screening_date ASC').all() as PayloadRow[];
  const items: CinemaScreening[] = [];
  for (const row of rows) {
    const parsed = CinemaScreeningSchema.safeParse(JSON.parse(row.payload_json) as unknown);
    if (parsed.success) items.push(parsed.data);
  }
  return items;
}

/** Replaces cached ZHS university sport courses. */
export function saveSportCourses(db: Database.Database, courses: readonly SportCourse[], updatedAt: string): void {
  const clear = db.prepare('DELETE FROM sport_courses');
  const insert = db.prepare('INSERT INTO sport_courses (id, title_norm, payload_json, updated_at) VALUES (?, ?, ?, ?)');
  const tx = db.transaction(() => {
    clear.run();
    for (const course of courses) {
      insert.run(course.id, normalizeSearchText(course.title), JSON.stringify(course), updatedAt);
    }
  });
  tx();
}

/** Loads all cached ZHS sport courses sorted alphabetically. */
export function getAllSportCourses(db: Database.Database): SportCourse[] {
  const rows = db.prepare('SELECT payload_json FROM sport_courses ORDER BY title_norm ASC').all() as PayloadRow[];
  const items: SportCourse[] = [];
  for (const row of rows) {
    const parsed = SportCourseSchema.safeParse(JSON.parse(row.payload_json) as unknown);
    if (parsed.success) items.push(parsed.data);
  }
  return items;
}

/** Replaces cached LMU news articles. */
export function saveNewsArticles(db: Database.Database, articles: readonly NewsArticle[], updatedAt: string): void {
  const clear = db.prepare('DELETE FROM news_articles');
  const insert = db.prepare('INSERT INTO news_articles (id, published_at, payload_json, updated_at) VALUES (?, ?, ?, ?)');
  const tx = db.transaction(() => {
    clear.run();
    for (const article of articles) {
      insert.run(article.id, article.publishedAt, JSON.stringify(article), updatedAt);
    }
  });
  tx();
}

/** Loads all cached LMU news articles newest first. */
export function getAllNewsArticles(db: Database.Database): NewsArticle[] {
  const rows = db.prepare('SELECT payload_json FROM news_articles ORDER BY published_at DESC').all() as PayloadRow[];
  const items: NewsArticle[] = [];
  for (const row of rows) {
    const parsed = NewsArticleSchema.safeParse(JSON.parse(row.payload_json) as unknown);
    if (parsed.success) items.push(parsed.data);
  }
  return items;
}

/** Records a successful upstream refresh for one sync source. */
export function recordSyncSuccess(db: Database.Database, source: SyncSourceName, itemCount: number, nowIso: string): void {
  db.prepare(
    `INSERT INTO sync_status (source, last_success_at, last_attempt_at, item_count, last_error)
     VALUES (?, ?, ?, ?, NULL)
     ON CONFLICT(source) DO UPDATE SET
       last_success_at = excluded.last_success_at,
       last_attempt_at = excluded.last_attempt_at,
       item_count = excluded.item_count,
       last_error = NULL`
  ).run(source, nowIso, nowIso, itemCount);
}

/** Records a failed upstream refresh while preserving the last successful snapshot timestamp. */
export function recordSyncFailure(db: Database.Database, source: SyncSourceName, errorMessage: string, nowIso: string): void {
  db.prepare(
    `INSERT INTO sync_status (source, last_success_at, last_attempt_at, item_count, last_error)
     VALUES (?, NULL, ?, 0, ?)
     ON CONFLICT(source) DO UPDATE SET
       last_attempt_at = excluded.last_attempt_at,
       last_error = excluded.last_error`
  ).run(source, nowIso, errorMessage.slice(0, 240));
}

/** Reads sync status telemetry for every upstream source. */
export function getSyncStatuses(db: Database.Database): SyncSourceStatus[] {
  const rows = db
    .prepare('SELECT source, last_success_at, last_attempt_at, item_count, last_error FROM sync_status ORDER BY source ASC')
    .all() as {
    source: string;
    last_success_at: string | null;
    last_attempt_at: string | null;
    item_count: number;
    last_error: string | null;
  }[];

  const statuses: SyncSourceStatus[] = [];
  for (const row of rows) {
    const parsedSource = SyncSourceNameSchema.safeParse(row.source);
    if (!parsedSource.success) continue;
    statuses.push({
      source: parsedSource.data,
      lastSuccessAt: row.last_success_at,
      lastAttemptAt: row.last_attempt_at,
      itemCount: row.item_count,
      lastError: row.last_error,
    });
  }
  return statuses;
}
