/**
 * SQLite repository for LMU Roomfinder buildings, floors, and room search.
 * Official Roomfinder links use the buildingCode (`bw...`), never buildingPartId (`bt...`),
 * because the official SPA redirects `bt...` links to `#/404`.
 */
import type Database from 'better-sqlite3';
import {
  normalizeCompactSearchText,
  normalizeSearchText,
  tokenizeSearchQuery,
  type BuildingDetail,
  type BuildingSummary,
  type Room,
  type RoomfinderBuildingsResponse,
  type RoomSearchResponse,
} from '@wandelgang/shared';

interface BuildingRow {
  id: string;
  building_code: string;
  street_id: string;
  street_name: string;
  title: string;
  aliases_json: string;
  extra_aliases_json: string;
  address: string;
  latitude: number;
  longitude: number;
  floor_count: number;
  room_count: number;
}

interface FloorRow {
  id: string;
  building_part_id: string;
  level: string;
  name: string;
  map_uri: string;
  plan_floor_id: string;
}

interface RoomRow {
  id: string;
  name: string;
  floor_id: string;
  floor_level: string;
  floor_name: string;
  building_part_id: string;
  building_code: string;
  building_title: string;
  plan_floor_id: string;
}

/** Builds the official LMU Roomfinder map link for a building using its `bw...` buildingCode. */
export function buildOfficialBuildingRoomfinderUrl(buildingCode: string): string {
  return `https://www.lmu.de/raumfinder/index.html#/building/${encodeURIComponent(buildingCode)}/map`;
}

/**
 * Builds the official LMU Roomfinder link for a room using the `bw...` buildingCode. LMU's floor list keeps one floor per
 * plan file and building, the one with the smallest id (it matched all 19 left-out floors on 2026-12-02); a room on a
 * left-out floor, 666 rooms such as Ludwigstr. 31 RG's, opened the official app without a map. Its link therefore opens
 * the listed floor with the same plan (`?level=`), and every other room is linked directly (`?room=`).
 */
export function buildOfficialRoomfinderUrl(buildingCode: string, roomId: string, floorId: string, planFloorId: string): string {
  const building = buildOfficialBuildingRoomfinderUrl(buildingCode);
  if (planFloorId !== floorId) return `${building}?level=${encodeURIComponent(planFloorId)}`;
  return `${building}?room=${encodeURIComponent(roomId)}`;
}

// The floor LMU's Roomfinder lists for floor f's plan: the smallest floor id with that plan in the same building code
const PLAN_FLOOR_SQL = `(
  SELECT MIN(pf.id) FROM rf_floors pf JOIN rf_buildings pb ON pb.id = pf.building_part_id
  WHERE pb.building_code = b.building_code AND pf.map_uri = f.map_uri
)`;

function parseCombinedAliases(aliasesJson: string, extraAliasesJson: string): string[] {
  const base = JSON.parse(aliasesJson) as string[];
  const extra = JSON.parse(extraAliasesJson || '[]') as string[];
  return [...base, ...extra];
}

function mapBuildingRow(row: BuildingRow): BuildingSummary {
  return {
    id: row.id,
    buildingCode: row.building_code,
    streetId: row.street_id,
    streetName: row.street_name,
    title: row.title,
    aliases: parseCombinedAliases(row.aliases_json, row.extra_aliases_json),
    address: row.address,
    coordinates: { latitude: row.latitude, longitude: row.longitude },
    floorCount: row.floor_count,
    roomCount: row.room_count,
    roomfinderUrl: buildOfficialBuildingRoomfinderUrl(row.building_code),
  };
}

const BUILDING_SUMMARY_SQL = `
SELECT
  b.id,
  b.building_code,
  b.street_id,
  s.name AS street_name,
  b.title,
  b.aliases_json,
  b.extra_aliases_json,
  b.address,
  b.latitude,
  b.longitude,
  (SELECT COUNT(*) FROM rf_floors f WHERE f.building_part_id = b.id) AS floor_count,
  (SELECT COUNT(*) FROM rf_rooms r JOIN rf_floors f ON r.floor_id = f.id WHERE f.building_part_id = b.id) AS room_count
FROM rf_buildings b
JOIN rf_streets s ON s.id = b.street_id
`;

const ROOM_SELECT_SQL = `
SELECT
  r.id,
  r.name,
  r.floor_id,
  f.level AS floor_level,
  f.name AS floor_name,
  b.id AS building_part_id,
  b.building_code AS building_code,
  b.title AS building_title,
  ${PLAN_FLOOR_SQL} AS plan_floor_id
FROM rf_rooms r
JOIN rf_floors f ON f.id = r.floor_id
JOIN rf_buildings b ON b.id = f.building_part_id
`;

/** Lists all LMU buildings ordered alphabetically along with aggregate building and room counts. */
export function listBuildings(db: Database.Database): RoomfinderBuildingsResponse {
  const rows = db.prepare(`${BUILDING_SUMMARY_SQL} ORDER BY b.title COLLATE NOCASE ASC`).all() as BuildingRow[];
  const buildings = rows.map(mapBuildingRow);
  const totalRooms = buildings.reduce((sum, b) => sum + b.roomCount, 0);
  return { buildings, totalBuildings: buildings.length, totalRooms };
}

/** Loads a single building with all its floors and rooms, or null if not found. */
export function getBuildingDetail(db: Database.Database, buildingId: string): BuildingDetail | null {
  const row = db.prepare(`${BUILDING_SUMMARY_SQL} WHERE b.id = ?`).get(buildingId) as BuildingRow | undefined;
  if (!row) return null;

  const summary = mapBuildingRow(row);
  const floorRows = db
    .prepare(
      `SELECT f.id, f.building_part_id, f.level, f.name, f.map_uri, ${PLAN_FLOOR_SQL} AS plan_floor_id
       FROM rf_floors f JOIN rf_buildings b ON b.id = f.building_part_id
       WHERE f.building_part_id = ? ORDER BY f.level ASC, f.name ASC`
    )
    .all(buildingId) as FloorRow[];
  const planFloorOf = new Map(floorRows.map((floor) => [floor.id, floor.plan_floor_id]));

  const roomRows = db
    .prepare(
      `SELECT r.id, r.name, r.floor_id
       FROM rf_rooms r
       JOIN rf_floors f ON f.id = r.floor_id
       WHERE f.building_part_id = ?
       ORDER BY r.name COLLATE NOCASE ASC`
    )
    .all(buildingId) as { id: string; name: string; floor_id: string }[];

  const roomsByFloor = new Map<string, { id: string; name: string; roomfinderUrl: string }[]>();
  for (const room of roomRows) {
    const list = roomsByFloor.get(room.floor_id) ?? [];
    list.push({
      id: room.id,
      name: room.name,
      roomfinderUrl: buildOfficialRoomfinderUrl(
        summary.buildingCode,
        room.id,
        room.floor_id,
        planFloorOf.get(room.floor_id) ?? room.floor_id
      ),
    });
    roomsByFloor.set(room.floor_id, list);
  }

  const floors = floorRows.map((floor) => {
    const rooms = roomsByFloor.get(floor.id) ?? [];
    return {
      id: floor.id,
      buildingPartId: floor.building_part_id,
      level: floor.level,
      name: floor.name,
      mapUri: floor.map_uri,
      roomCount: rooms.length,
      rooms,
    };
  });

  return { ...summary, floors };
}

/**
 * Normalized query keys shared by building and room search: exact form, spacing-insensitive form,
 * punctuation- and zero-insensitive compact form, and fallback tokens.
 */
interface SearchKeys {
  normalized: string;
  spaceless: string;
  compact: string;
  tokens: readonly string[];
}

function buildSearchKeys(rawQuery: string): SearchKeys {
  const normalized = normalizeSearchText(rawQuery);
  return {
    normalized,
    spaceless: normalized.replace(/ /g, ''),
    compact: normalizeCompactSearchText(rawQuery),
    tokens: tokenizeSearchQuery(rawQuery),
  };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function queryBuildings(db: Database.Database, keys: SearchKeys, limit: number): BuildingRow[] {
  const params = {
    likeNorm: `%${escapeLike(keys.normalized)}%`,
    norm: keys.normalized,
    compact: keys.compact,
    likeCompact: `%${escapeLike(keys.compact)}%`,
    prefixNorm: `${escapeLike(keys.normalized)}%`,
    prefixCompact: `${escapeLike(keys.compact)}%`,
    limit,
  };

  // Tiered ranking: exact title/code, exact compact, title prefix, compact prefix, alias/street substring.
  const primaryRows = db
    .prepare(
      `${BUILDING_SUMMARY_SQL}
       WHERE b.title_norm LIKE :likeNorm ESCAPE '\\'
          OR b.aliases_norm LIKE :likeNorm ESCAPE '\\'
          OR s.name_norm LIKE :likeNorm ESCAPE '\\'
          OR lower(b.building_code) = :norm
          OR lower(b.id) = :norm
          OR (:compact != '' AND (b.title_compact LIKE :likeCompact ESCAPE '\\' OR b.aliases_compact LIKE :likeCompact ESCAPE '\\' OR s.name_compact LIKE :likeCompact ESCAPE '\\'))
       ORDER BY
         CASE
           WHEN b.title_norm = :norm OR lower(b.building_code) = :norm OR lower(b.id) = :norm THEN 0
           WHEN :compact != '' AND (b.title_compact = :compact OR b.aliases_compact = :compact OR s.name_compact = :compact) THEN 1
           WHEN b.title_norm LIKE :prefixNorm ESCAPE '\\' THEN 2
           WHEN :compact != '' AND (b.title_compact LIKE :prefixCompact ESCAPE '\\' OR b.aliases_compact LIKE :prefixCompact ESCAPE '\\' OR s.name_compact LIKE :prefixCompact ESCAPE '\\') THEN 3
           WHEN b.aliases_norm LIKE :likeNorm ESCAPE '\\' OR s.name_norm LIKE :likeNorm ESCAPE '\\' THEN 4
           ELSE 5
         END,
         b.title COLLATE NOCASE ASC
       LIMIT :limit`
    )
    .all(params) as BuildingRow[];

  const tokens = keys.tokens;
  if (primaryRows.length >= limit || tokens.length < 2) {
    return primaryRows;
  }

  const cappedTokens = tokens.slice(0, 5);
  const clauses = cappedTokens.map(
    () =>
      "(b.title_norm || ' ' || b.aliases_norm || ' ' || s.name_norm || ' ' || b.title_compact || ' ' || b.aliases_compact || ' ' || s.name_compact) LIKE ? ESCAPE '\\'"
  );
  const tokenParams = [...cappedTokens.map((t) => `%${escapeLike(t)}%`), limit];
  const tokenRows = db
    .prepare(`${BUILDING_SUMMARY_SQL} WHERE ${clauses.join(' AND ')} ORDER BY b.title COLLATE NOCASE ASC LIMIT ?`)
    .all(...tokenParams) as BuildingRow[];

  const merged = [...primaryRows];
  const seen = new Set(primaryRows.map((r) => r.id));
  for (const row of tokenRows) {
    if (seen.has(row.id) || merged.length >= limit) continue;
    seen.add(row.id);
    merged.push(row);
  }
  return merged;
}

function queryRooms(db: Database.Database, keys: SearchKeys, limit: number): RoomRow[] {
  const params = {
    likeNorm: `%${escapeLike(keys.normalized)}%`,
    norm: keys.normalized,
    spaceless: keys.spaceless,
    compact: keys.compact,
    likeCompact: `%${escapeLike(keys.compact)}%`,
    prefixNorm: `${escapeLike(keys.normalized)}%`,
    prefixCompact: `${escapeLike(keys.compact)}%`,
    limit,
  };

  // Tiered ranking: exact name, spacing-insensitive exact, compact exact, name prefix, compact prefix, rest.
  const primaryRows = db
    .prepare(
      `${ROOM_SELECT_SQL}
       WHERE r.name_norm LIKE :likeNorm ESCAPE '\\'
          OR lower(r.id) LIKE :likeNorm ESCAPE '\\'
          OR (:compact != '' AND r.name_compact LIKE :likeCompact ESCAPE '\\')
       ORDER BY
         CASE
           WHEN r.name_norm = :norm THEN 0
           WHEN replace(r.name_norm, ' ', '') = :spaceless THEN 1
           WHEN :compact != '' AND r.name_compact = :compact THEN 2
           WHEN r.name_norm LIKE :prefixNorm ESCAPE '\\' THEN 3
           WHEN :compact != '' AND r.name_compact LIKE :prefixCompact ESCAPE '\\' THEN 4
           ELSE 5
         END,
         r.name COLLATE NOCASE ASC,
         b.title COLLATE NOCASE ASC
       LIMIT :limit`
    )
    .all(params) as RoomRow[];

  const tokens = keys.tokens;
  if (primaryRows.length >= limit || tokens.length < 2) {
    return primaryRows;
  }

  const cappedTokens = tokens.slice(0, 5);
  const clauses = cappedTokens.map(
    () =>
      "(r.name_norm || ' ' || r.name_compact || ' ' || b.title_norm || ' ' || b.aliases_norm || ' ' || b.title_compact || ' ' || b.aliases_compact) LIKE ? ESCAPE '\\'"
  );
  const tokenParams = [...cappedTokens.map((t) => `%${escapeLike(t)}%`), limit];
  const tokenRows = db
    .prepare(`${ROOM_SELECT_SQL} WHERE ${clauses.join(' AND ')} ORDER BY r.name COLLATE NOCASE ASC LIMIT ?`)
    .all(...tokenParams) as RoomRow[];

  const merged = [...primaryRows];
  const seen = new Set(primaryRows.map((r) => r.id));
  for (const row of tokenRows) {
    if (seen.has(row.id) || merged.length >= limit) continue;
    seen.add(row.id);
    merged.push(row);
  }
  return merged;
}

/** Searches buildings (title, aliases, street, code) and rooms (name, compact code, building+room tokens),
 * ranking exact matches above spacing- and punctuation-insensitive compact matches. */
export function searchRoomfinder(db: Database.Database, rawQuery: string, limit = 30): RoomSearchResponse {
  const keys = buildSearchKeys(rawQuery);
  if (keys.normalized.length === 0) {
    return { query: rawQuery.trim(), buildings: [], rooms: [] };
  }

  const buildingRows = queryBuildings(db, keys, limit);
  const roomRows = queryRooms(db, keys, limit);

  const rooms: Room[] = roomRows.map((r) => ({
    id: r.id,
    name: r.name,
    floorId: r.floor_id,
    floorLevel: r.floor_level,
    floorName: r.floor_name,
    buildingPartId: r.building_part_id,
    buildingTitle: r.building_title,
    roomfinderUrl: buildOfficialRoomfinderUrl(r.building_code, r.id, r.floor_id, r.plan_floor_id),
  }));

  return {
    query: rawQuery.trim(),
    buildings: buildingRows.map(mapBuildingRow),
    rooms,
  };
}
