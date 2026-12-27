/**
 * Roomfinder search quality: tiered ranking (exact above compact matches), space- and zero-insensitive
 * room codes, official bw-code links, catalog aliases, and compact-column migration from v0.1.1
 * databases (COMPACT_NORMALIZER_VERSION in database.ts).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { normalizeCompactSearchText } from '@wandelgang/shared';
import { openDatabase } from '../../packages/server/src/db/database.ts';
import {
  buildOfficialBuildingRoomfinderUrl,
  buildOfficialRoomfinderUrl,
  OFFICIAL_ROOMFINDER_START,
} from '../../packages/server/src/db/officialRoomfinder.ts';
import { getBuildingDetail, searchRoomfinder } from '../../packages/server/src/db/roomfinderRepo.ts';

/** Main building plus one Martinsried building, mirroring the shapes used by roomfinder.json. */
const MINI_SEED = {
  streets: [{ id: 'st-gsp', name: 'Geschwister-Scholl-Platz' }],
  buildings: [
    {
      id: 'bt0030',
      buildingCode: 'bw2955',
      streetId: 'st-gsp',
      title: 'Geschwister-Scholl-Platz 1',
      aliases: ['Hauptgebäude'],
      address: 'Geschwister-Scholl-Platz 1, 80799 München',
      lat: 48.15085,
      lng: 11.58025,
    },
  ],
  floors: [{ id: 'fl-eg', buildingPartId: 'bt0030', level: 'EG', name: 'Erdgeschoss', mapUri: '' }],
  rooms: [
    { id: '002101224_', name: 'M 118', floorId: 'fl-eg' },
    { id: '002101225_', name: 'M 01.018', floorId: 'fl-eg' },
    { id: '002101226_', name: 'N 071', floorId: 'fl-eg' },
  ],
};

const V011_SCHEMA_SQL = `
CREATE TABLE rf_streets (id TEXT PRIMARY KEY, name TEXT NOT NULL, name_norm TEXT NOT NULL);
CREATE TABLE rf_buildings (
  id TEXT PRIMARY KEY, building_code TEXT NOT NULL, street_id TEXT NOT NULL, title TEXT NOT NULL,
  title_norm TEXT NOT NULL, aliases_json TEXT NOT NULL, aliases_norm TEXT NOT NULL,
  address TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL
);
CREATE TABLE rf_floors (id TEXT PRIMARY KEY, building_part_id TEXT NOT NULL, level TEXT NOT NULL, name TEXT NOT NULL, map_uri TEXT NOT NULL);
CREATE TABLE rf_rooms (id TEXT PRIMARY KEY, name TEXT NOT NULL, name_norm TEXT NOT NULL, floor_id TEXT NOT NULL);
`;

function makeTempDbPath(label: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `wandelgang-rf-${label}-`));
  return path.join(dir, 'test.sqlite');
}

describe('Roomfinder search ranking', () => {
  let db: Database.Database;

  beforeAll(() => {
    db = openDatabase(':memory:', { roomfinderAliases: { bt0030: ['GSP', 'Audimax'] } });
  });
  afterAll(() => {
    db.close();
  });

  it('ranks exact room-code matches above compact-code matches (M 118 over M 01.018)', () => {
    const res = searchRoomfinder(db, 'M 118');
    expect(res.rooms[0]?.name).toBe('M 118');
    expect(res.rooms[0]?.buildingPartId).toBe('bt0030');
    expect(res.rooms.some((r) => r.name === 'M 01.018')).toBe(false);
  });

  it('finds spaced room codes when typed glued (M118, N071)', () => {
    const glued = searchRoomfinder(db, 'M118');
    expect(glued.rooms[0]?.name).toBe('M 118');
    expect(glued.rooms[0]?.buildingPartId).toBe('bt0030');

    const zeroPadded = searchRoomfinder(db, 'N071');
    expect(zeroPadded.rooms.some((r) => r.name === 'N 071')).toBe(true);
  });

  it('keeps distinct structured codes apart so M 01.018 is not found as M118', () => {
    const res = searchRoomfinder(db, 'M118');
    expect(res.rooms.some((r) => r.name === 'M 01.018')).toBe(false);
    const full = searchRoomfinder(db, 'M 01.018');
    expect(full.rooms.some((r) => r.name === 'M 01.018')).toBe(true);
  });

  it('returns street-addressed buildings above token-fallback rooms and resolves aliases', () => {
    const street = searchRoomfinder(db, 'Schellingstr 3');
    expect(street.buildings[0]?.id).toBe('bt0203');
    expect(street.buildings[0]?.roomfinderUrl).toMatch(/\/building\/bw\d+\/map$/);

    expect(searchRoomfinder(db, 'GSP').buildings[0]?.id).toBe('bt0030');
    expect(searchRoomfinder(db, 'Audimax').buildings[0]?.id).toBe('bt0030');
  });

  it('builds official Roomfinder links from bw building codes, never bt ids', () => {
    expect(buildOfficialRoomfinderUrl('bw2955', '002101224_', 'g295500', 'g295500')).toBe(
      'https://www.lmu.de/raumfinder/index.html#/building/bw2955/map?room=002101224_'
    );
    const res = searchRoomfinder(db, 'GSP');
    for (const building of res.buildings) {
      expect(building.roomfinderUrl).toMatch(/https:\/\/www\.lmu\.de\/raumfinder\/index\.html#\/building\/bw\d+\/map$/);
    }
    for (const room of res.rooms) {
      expect(room.roomfinderUrl).toMatch(/\/building\/bw\d+\/map\?room=[\w-]+$/);
    }
  });

  // The new official Roomfinder (2026-12-17) lists neither Leopoldstr. 30 nor Lindwurmstr. 23; an old link there shows
  // "Not found", so the app opens the Roomfinder's start page for them
  it('links buildings the official Roomfinder no longer lists to its start page', () => {
    expect(buildOfficialBuildingRoomfinderUrl('bw0580')).toBe(OFFICIAL_ROOMFINDER_START);
    expect(buildOfficialRoomfinderUrl('bw1640', '164000001_', 'g164000', 'g164000')).toBe(OFFICIAL_ROOMFINDER_START);
    expect(buildOfficialRoomfinderUrl('bw1640', '164000001_', 'g164001', 'g164000')).toBe(OFFICIAL_ROOMFINDER_START);
    expect(OFFICIAL_ROOMFINDER_START).toBe('https://www.lmu.de/raumfinder/');
  });

  // LMU's floor list keeps one floor per plan file and building; a room on a left-out floor (Ludwigstr. 31 RG shares the
  // plans of Ludwigstr. 31) opened the official app without a map, so it links to the listed floor with its plan
  it('links rooms on floors that share a plan to that plan with ?level=, and all other rooms with ?room=', () => {
    expect(buildOfficialRoomfinderUrl('bw0121', '012300001_', 'g012300', 'g012100')).toBe(
      'https://www.lmu.de/raumfinder/index.html#/building/bw0121/map?level=g012100'
    );
    const rear = getBuildingDetail(db, 'bt0123');
    const rearGround = rear?.floors.find((floor) => floor.id === 'g012300');
    expect(rearGround?.rooms.length).toBeGreaterThan(0);
    for (const room of rearGround?.rooms ?? []) expect(room.roomfinderUrl).toMatch(/\/building\/bw0121\/map\?level=g012100$/);
    const front = getBuildingDetail(db, 'bt0121');
    for (const room of front?.floors.flatMap((floor) => floor.rooms) ?? []) expect(room.roomfinderUrl).toMatch(/\?room=0121/);

    const searched = searchRoomfinder(db, 'Ludwigstr. 31 RG').rooms.filter((room) => room.floorId === 'g012300');
    expect(searched.length).toBeGreaterThan(0);
    for (const room of searched) expect(room.roomfinderUrl).toMatch(/\?level=g012100$/);
  });

  // Every 50th seeded room is searched for, some hundred searches: on a loaded machine they ran past the 5 s default
  it('every seeded room name compact-matches its spaceless typed form', () => {
    const seed = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'packages/server/src/data/roomfinder.json'), 'utf8')) as {
      rooms: { id: string; name: string }[];
    };
    expect(seed.rooms.length).toBeGreaterThan(20_000);

    const sample = seed.rooms.filter((_, index) => index % 50 === 0);
    for (const room of sample) {
      const spaceless = room.name.replace(/\s+/g, '');
      const hits = searchRoomfinder(db, spaceless, 30).rooms;
      expect(
        hits.some((hit) => hit.id === room.id),
        `spaceless query "${spaceless}" must find room "${room.name}"`
      ).toBe(true);
      expect(normalizeCompactSearchText(room.name)).toBe(normalizeCompactSearchText(spaceless));
    }
  }, 30_000);
});

describe('Roomfinder compact-column migration', () => {
  it('adds and backfills compact columns when opening a v0.1.1 database', () => {
    const dbPath = makeTempDbPath('v011');
    const raw = new Database(dbPath);
    raw.exec(V011_SCHEMA_SQL);
    const insertRoom = raw.prepare("INSERT INTO rf_rooms (id, name, name_norm, floor_id) VALUES ('r1', 'N 071', 'n 071', 'f1')");
    raw.exec("INSERT INTO rf_streets (id, name, name_norm) VALUES ('s1', 'Schellingstr.', 'schellingstr.')");
    raw.exec(
      "INSERT INTO rf_buildings (id, building_code, street_id, title, title_norm, aliases_json, aliases_norm, address, latitude, longitude) VALUES ('b1', 'bw0001', 's1', 'Alte Bibliothek', 'alte bibliothek', '[]', '', 'München', 48.1, 11.5)"
    );
    raw.exec("INSERT INTO rf_floors (id, building_part_id, level, name, map_uri) VALUES ('f1', 'b1', 'EG', 'Erdgeschoss', '')");
    insertRoom.run();
    raw.close();

    const migrated = openDatabase(dbPath, { seedRoomfinderData: false });
    const room = migrated.prepare("SELECT name_compact FROM rf_rooms WHERE id = 'r1'").get() as { name_compact: string };
    expect(room.name_compact).toBe('n71');
    const building = migrated.prepare("SELECT title_compact FROM rf_buildings WHERE id = 'b1'").get() as { title_compact: string };
    expect(building.title_compact).toBe('altebibliothek');
    expect(migrated.pragma('user_version', { simple: true })).toBe(2);
    migrated.close();
  });

  it('recomputes stale compact values when the normalizer version is below the current one', () => {
    const dbPath = makeTempDbPath('stale');
    const created = openDatabase(dbPath, { customRoomfinderSeed: MINI_SEED });
    created.prepare("UPDATE rf_rooms SET name_compact = 'stale' WHERE id = '002101226_'").run();
    created.pragma('user_version = 0');
    created.close();

    const reopened = openDatabase(dbPath, { seedRoomfinderData: false });
    const room = reopened.prepare("SELECT name_compact FROM rf_rooms WHERE id = '002101226_'").get() as { name_compact: string };
    expect(room.name_compact).toBe('n71');
    reopened.close();
  });

  it('seeds a fresh database with the current normalizer and marks it, so reopen does not recompute', () => {
    const dbPath = makeTempDbPath('fresh');
    const created = openDatabase(dbPath, { customRoomfinderSeed: MINI_SEED });
    created.prepare("UPDATE rf_rooms SET name_compact = 'untouched' WHERE id = '002101224_'").run();
    created.close();

    const reopened = openDatabase(dbPath, { seedRoomfinderData: false });
    const room = reopened.prepare("SELECT name_compact FROM rf_rooms WHERE id = '002101224_'").get() as { name_compact: string };
    expect(room.name_compact).toBe('untouched');
    reopened.close();
  });
});
