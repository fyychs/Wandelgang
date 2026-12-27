/**
 * SQLite database initialization (better-sqlite3, WAL mode), schema creation, idempotent migrations
 * for compact Roomfinder search columns, JSON-catalog library reconciliation, and Roomfinder seeding.
 */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { z } from 'zod';
import { LibrarySchema, normalizeCompactSearchText, normalizeSearchText, type Library, type SyncSourceName } from '@wandelgang/shared';
import { markStoredClosedDays } from './cacheRepo.ts';

const RoomfinderSeedSchema = z.object({
  streets: z.array(z.object({ id: z.string(), name: z.string() })),
  buildings: z.array(
    z.object({
      id: z.string(),
      buildingCode: z.string(),
      streetId: z.string(),
      title: z.string(),
      aliases: z.array(z.string()),
      address: z.string(),
      lat: z.number(),
      lng: z.number(),
    })
  ),
  floors: z.array(
    z.object({
      id: z.string(),
      buildingPartId: z.string(),
      level: z.string(),
      name: z.string(),
      mapUri: z.string(),
    })
  ),
  rooms: z.array(z.object({ id: z.string(), name: z.string(), floorId: z.string() })),
});

export type RoomfinderSeed = z.infer<typeof RoomfinderSeedSchema>;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS rf_streets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_norm TEXT NOT NULL,
  name_compact TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS rf_buildings (
  id TEXT PRIMARY KEY,
  building_code TEXT NOT NULL,
  street_id TEXT NOT NULL REFERENCES rf_streets(id),
  title TEXT NOT NULL,
  title_norm TEXT NOT NULL,
  title_compact TEXT NOT NULL DEFAULT '',
  aliases_json TEXT NOT NULL,
  extra_aliases_json TEXT NOT NULL DEFAULT '[]',
  aliases_norm TEXT NOT NULL,
  aliases_compact TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS rf_floors (
  id TEXT PRIMARY KEY,
  building_part_id TEXT NOT NULL REFERENCES rf_buildings(id),
  level TEXT NOT NULL,
  name TEXT NOT NULL,
  map_uri TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rf_rooms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_norm TEXT NOT NULL,
  name_compact TEXT NOT NULL DEFAULT '',
  floor_id TEXT NOT NULL REFERENCES rf_floors(id)
);

CREATE INDEX IF NOT EXISTS idx_rf_buildings_street ON rf_buildings(street_id);
CREATE INDEX IF NOT EXISTS idx_rf_floors_building ON rf_floors(building_part_id);
CREATE INDEX IF NOT EXISTS idx_rf_rooms_floor ON rf_rooms(floor_id);
CREATE INDEX IF NOT EXISTS idx_rf_rooms_name_norm ON rf_rooms(name_norm);

CREATE TABLE IF NOT EXISTS mensa_menus (
  canteen_id TEXT NOT NULL,
  menu_date TEXT NOT NULL,
  dishes_json TEXT NOT NULL,
  closed_json TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (canteen_id, menu_date)
);

CREATE TABLE IF NOT EXISTS libraries (
  id TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cinema_screenings (
  id TEXT PRIMARY KEY,
  screening_date TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sport_courses (
  id TEXT PRIMARY KEY,
  title_norm TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS news_articles (
  id TEXT PRIMARY KEY,
  published_at TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_status (
  source TEXT PRIMARY KEY,
  last_success_at TEXT,
  last_attempt_at TEXT,
  item_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS translation_cache (
  text_hash TEXT NOT NULL,
  source_lang TEXT NOT NULL,
  target_lang TEXT NOT NULL,
  source_text TEXT NOT NULL,
  translated_text TEXT NOT NULL,
  provider TEXT NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  last_used_at TEXT NOT NULL,
  PRIMARY KEY (text_hash, source_lang, target_lang)
);

CREATE TABLE IF NOT EXISTS http_cache (
  url TEXT PRIMARY KEY,
  etag TEXT,
  last_modified TEXT,
  body_hash TEXT NOT NULL,
  checked_at TEXT NOT NULL,
  parser_version INTEGER NOT NULL DEFAULT 0
);
`;

const COMPACT_INDEXES_SQL = `
CREATE INDEX IF NOT EXISTS idx_rf_streets_name_compact ON rf_streets(name_compact);
CREATE INDEX IF NOT EXISTS idx_rf_buildings_title_compact ON rf_buildings(title_compact);
CREATE INDEX IF NOT EXISTS idx_rf_rooms_name_compact ON rf_rooms(name_compact);
`;

const SYNC_SOURCES: readonly SyncSourceName[] = ['mensa', 'libraries', 'cinema', 'sports', 'news'];

function resolveRoomfinderSeedPath(): string | null {
  const entryDir = process.argv[1] ? path.dirname(path.resolve(process.argv[1])) : process.cwd();
  const candidates = [
    path.resolve(process.cwd(), 'packages/server/src/data/roomfinder.json'),
    path.resolve(process.cwd(), 'data-seed/roomfinder.json'),
    path.resolve(entryDir, '../data-seed/roomfinder.json'),
    path.resolve(entryDir, '../data/roomfinder.json'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
}

function getColumnNames(db: Database.Database, table: string): Set<string> {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return new Set(rows.map((r) => r.name));
}

function ensureColumn(db: Database.Database, table: string, column: string, definition: string): boolean {
  const columns = getColumnNames(db, table);
  if (columns.has(column)) return false;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  return true;
}

/**
 * Bumped whenever `normalizeCompactSearchText` semantics change (v2: leading-zero stripping moved
 * after punctuation removal). Existing databases below this version recompute their compact
 * search columns once on open, so stale keys never survive a normalizer change.
 */
const COMPACT_NORMALIZER_VERSION = 2;

/** Recomputes the compact search columns of every street, building, and room row in one transaction. */
function recomputeCompactSearchColumns(db: Database.Database): void {
  const streets = db.prepare('SELECT id, name FROM rf_streets').all() as { id: string; name: string }[];
  const buildings = db.prepare('SELECT id, title, aliases_json, extra_aliases_json FROM rf_buildings').all() as {
    id: string;
    title: string;
    aliases_json: string;
    extra_aliases_json: string;
  }[];
  const rooms = db.prepare('SELECT id, name FROM rf_rooms').all() as { id: string; name: string }[];

  const updateStreet = db.prepare('UPDATE rf_streets SET name_compact = ? WHERE id = ?');
  const updateBuilding = db.prepare('UPDATE rf_buildings SET title_compact = ?, aliases_compact = ? WHERE id = ?');
  const updateRoom = db.prepare('UPDATE rf_rooms SET name_compact = ? WHERE id = ?');

  const tx = db.transaction(() => {
    for (const s of streets) {
      updateStreet.run(normalizeCompactSearchText(s.name), s.id);
    }
    for (const b of buildings) {
      const baseAliases = JSON.parse(b.aliases_json) as string[];
      const extraAliases = JSON.parse(b.extra_aliases_json || '[]') as string[];
      const mergedAliases = [...baseAliases, ...extraAliases].join(' ');
      updateBuilding.run(normalizeCompactSearchText(b.title), normalizeCompactSearchText(mergedAliases), b.id);
    }
    for (const r of rooms) {
      updateRoom.run(normalizeCompactSearchText(r.name), r.id);
    }
  });
  tx();
}

function migrateRoomfinderSchema(db: Database.Database): void {
  const addedCompactColumns = [
    ensureColumn(db, 'rf_streets', 'name_compact', "TEXT NOT NULL DEFAULT ''"),
    ensureColumn(db, 'rf_buildings', 'title_compact', "TEXT NOT NULL DEFAULT ''"),
    ensureColumn(db, 'rf_buildings', 'extra_aliases_json', "TEXT NOT NULL DEFAULT '[]'"),
    ensureColumn(db, 'rf_buildings', 'aliases_compact', "TEXT NOT NULL DEFAULT ''"),
    ensureColumn(db, 'rf_rooms', 'name_compact', "TEXT NOT NULL DEFAULT ''"),
  ].some((added) => added);
  db.exec(COMPACT_INDEXES_SQL);

  const userVersion = db.pragma('user_version', { simple: true }) as number;
  if (!addedCompactColumns && userVersion >= COMPACT_NORMALIZER_VERSION) return;

  recomputeCompactSearchColumns(db);
  db.pragma(`user_version = ${COMPACT_NORMALIZER_VERSION}`);
}

function mergeUniqueAliases(base: readonly string[], extra: readonly string[]): string[] {
  const seen = new Set(base.map((a) => normalizeSearchText(a)));
  const uniqueExtra: string[] = [];
  for (const alias of extra) {
    const norm = normalizeSearchText(alias);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    uniqueExtra.push(alias);
  }
  return uniqueExtra;
}

/** Applies curated nicknames from roomfinder-aliases.json idempotently onto rf_buildings search columns. */
export function applyRoomfinderAliases(db: Database.Database, aliasesByBuildingId: Record<string, readonly string[]>): void {
  const rows = db.prepare('SELECT id, aliases_json FROM rf_buildings').all() as { id: string; aliases_json: string }[];
  const update = db.prepare('UPDATE rf_buildings SET extra_aliases_json = ?, aliases_norm = ?, aliases_compact = ? WHERE id = ?');

  const tx = db.transaction(() => {
    for (const row of rows) {
      const baseAliases = JSON.parse(row.aliases_json) as string[];
      const rawExtra = aliasesByBuildingId[row.id] ?? [];
      const extraAliases = mergeUniqueAliases(baseAliases, rawExtra);
      const joined = [...baseAliases, ...extraAliases].join(' ');
      update.run(JSON.stringify(extraAliases), normalizeSearchText(joined), normalizeCompactSearchText(joined), row.id);
    }
  });
  tx();
}

/** Inserts a parsed RoomfinderSeed into an empty SQLite database in one transaction. */
export function seedRoomfinder(db: Database.Database, seed: RoomfinderSeed): void {
  const insertStreet = db.prepare('INSERT OR REPLACE INTO rf_streets (id, name, name_norm, name_compact) VALUES (?, ?, ?, ?)');
  const insertBuilding = db.prepare(
    `INSERT OR REPLACE INTO rf_buildings
     (id, building_code, street_id, title, title_norm, title_compact, aliases_json, extra_aliases_json, aliases_norm, aliases_compact, address, latitude, longitude)
     VALUES (?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?)`
  );
  const insertFloor = db.prepare('INSERT OR REPLACE INTO rf_floors (id, building_part_id, level, name, map_uri) VALUES (?, ?, ?, ?, ?)');
  const insertRoom = db.prepare('INSERT OR REPLACE INTO rf_rooms (id, name, name_norm, name_compact, floor_id) VALUES (?, ?, ?, ?, ?)');

  const run = db.transaction(() => {
    for (const s of seed.streets) {
      insertStreet.run(s.id, s.name, normalizeSearchText(s.name), normalizeCompactSearchText(s.name));
    }
    for (const b of seed.buildings) {
      const joinedAliases = b.aliases.join(' ');
      insertBuilding.run(
        b.id,
        b.buildingCode,
        b.streetId,
        b.title,
        normalizeSearchText(b.title),
        normalizeCompactSearchText(b.title),
        JSON.stringify(b.aliases),
        normalizeSearchText(joinedAliases),
        normalizeCompactSearchText(joinedAliases),
        b.address,
        b.lat,
        b.lng
      );
    }
    for (const f of seed.floors) {
      insertFloor.run(f.id, f.buildingPartId, f.level, f.name, f.mapUri);
    }
    for (const r of seed.rooms) {
      insertRoom.run(r.id, r.name, normalizeSearchText(r.name), normalizeCompactSearchText(r.name), r.floorId);
    }
  });
  run();
}

/**
 * Reconciles cached SQLite library records with curated JSON-catalog entries (phone, subjects,
 * facilities, study areas, new entries) while preserving live-synced opening hours.
 */
export function reconcileLibrariesWithCatalog(db: Database.Database, catalogLibraries: readonly Library[]): void {
  const existingRows = db.prepare('SELECT id, payload_json FROM libraries').all() as { id: string; payload_json: string }[];
  const existingMap = new Map<string, Library>();
  for (const row of existingRows) {
    const parsed = LibrarySchema.safeParse(JSON.parse(row.payload_json) as unknown);
    if (parsed.success) existingMap.set(row.id, parsed.data);
  }

  const upsert = db.prepare('INSERT OR REPLACE INTO libraries (id, payload_json, updated_at) VALUES (?, ?, ?)');
  const nowIso = new Date().toISOString();

  const tx = db.transaction(() => {
    for (const catalogLib of catalogLibraries) {
      const existing = existingMap.get(catalogLib.id);
      const merged: Library = existing
        ? {
            ...catalogLib,
            rawHoursText: existing.rawHoursText || catalogLib.rawHoursText,
            openingHours: existing.openingHours.length > 0 ? existing.openingHours : catalogLib.openingHours,
            note: existing.note ?? catalogLib.note,
            // English belongs to its German: a live note waiting for its translation gets none of the catalog's
            noteEn: existing.noteEn ?? (existing.note === null || existing.note === catalogLib.note ? catalogLib.noteEn : null),
          }
        : catalogLib;
      upsert.run(merged.id, JSON.stringify(merged), nowIso);
    }
  });
  tx();
}

function seedSyncStatusRows(db: Database.Database): void {
  const insert = db.prepare(
    'INSERT OR IGNORE INTO sync_status (source, last_success_at, last_attempt_at, item_count, last_error) VALUES (?, NULL, NULL, 0, NULL)'
  );
  for (const source of SYNC_SOURCES) {
    insert.run(source);
  }
}

export interface OpenDatabaseOptions {
  seedRoomfinderData?: boolean;
  customRoomfinderSeed?: RoomfinderSeed;
  baselineLibraries?: readonly Library[];
  roomfinderAliases?: Record<string, readonly string[]>;
}

/** Adds the parser-version column to databases created before parser-output invalidation existed. */
function migrateHttpCacheSchema(db: Database.Database): void {
  const columns = db.prepare('PRAGMA table_info(http_cache)').all() as { name: string }[];
  if (!columns.some((column) => column.name === 'parser_version')) {
    db.exec('ALTER TABLE http_cache ADD COLUMN parser_version INTEGER NOT NULL DEFAULT 0');
  }
}

/** Opens the SQLite database, ensures schema and migrations exist, and seeds baseline LMU datasets. */
export function openDatabase(databasePath: string, options: OpenDatabaseOptions = {}): Database.Database {
  if (databasePath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });
  }
  const db = new Database(databasePath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.exec(SCHEMA_SQL);
  migrateHttpCacheSchema(db);
  ensureColumn(db, 'mensa_menus', 'closed_json', 'TEXT');
  markStoredClosedDays(db);
  migrateRoomfinderSchema(db);
  seedSyncStatusRows(db);
  if (options.baselineLibraries) {
    reconcileLibrariesWithCatalog(db, options.baselineLibraries);
  }

  const shouldSeedRoomfinder = options.seedRoomfinderData ?? true;
  if (shouldSeedRoomfinder) {
    const existing = db.prepare('SELECT COUNT(*) as cnt FROM rf_buildings').get() as { cnt: number };
    if (existing.cnt === 0) {
      if (options.customRoomfinderSeed) {
        seedRoomfinder(db, options.customRoomfinderSeed);
      } else {
        const seedPath = resolveRoomfinderSeedPath();
        if (seedPath) {
          const parsed = RoomfinderSeedSchema.parse(JSON.parse(fs.readFileSync(seedPath, 'utf8')));
          seedRoomfinder(db, parsed);
        }
      }
    }
    if (options.roomfinderAliases) {
      applyRoomfinderAliases(db, options.roomfinderAliases);
    }
  }
  return db;
}
