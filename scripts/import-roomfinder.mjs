/**
 * Imports and compacts the LMU Roomfinder dataset (streets, buildings, floors, rooms) into
 * packages/server/src/data/roomfinder.json. The source is a directory holding 2_street.json,
 * 3_building.json, 5_floor.json and 6_room.json; where the bundled seed came from and under which
 * license is recorded in docs/THIRD_PARTY.md.
 *
 * Usage: npm run import:roomfinder -- <source-directory>
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const sourceArg = process.argv[2];
if (!sourceArg) {
  console.error('Usage: npm run import:roomfinder -- <directory with 2_street.json, 3_building.json, 5_floor.json, 6_room.json>');
  process.exit(64);
}
const sourceDir = path.resolve(sourceArg);
const outFile = path.resolve(root, 'packages/server/src/data/roomfinder.json');

function loadJson(name) {
  return JSON.parse(fs.readFileSync(path.join(sourceDir, name), 'utf8'));
}

const rawStreets = loadJson('2_street.json');
const rawBuildings = loadJson('3_building.json');
const rawFloors = loadJson('5_floor.json');
const rawRooms = loadJson('6_room.json');

const streets = rawStreets
  .map((s) => ({ id: String(s.code).trim(), name: String(s.name).trim() }))
  .filter((s) => s.id.length > 0 && s.name.length > 0);
const streetIds = new Set(streets.map((s) => s.id));

const buildings = rawBuildings
  .filter((b) => streetIds.has(String(b.streetCode).trim()))
  .map((b) => ({
    id: String(b.buildingPartCode).trim(),
    buildingCode: String(b.buildingCode).trim(),
    streetId: String(b.streetCode).trim(),
    title: String(b.title).trim(),
    aliases: Array.isArray(b.aliases) ? b.aliases.map((a) => String(a).trim()).filter(Boolean) : [],
    address: String(b.address).replace(/\s+,/g, ',').trim(),
    lat: Number(b.lat),
    lng: Number(b.lng),
  }));
const buildingIds = new Set(buildings.map((b) => b.id));

const floors = rawFloors
  .filter((f) => buildingIds.has(String(f.buildingPartCode).trim()))
  .map((f) => ({
    id: String(f.code).trim(),
    buildingPartId: String(f.buildingPartCode).trim(),
    level: String(f.level).trim(),
    name: String(f.name).trim(),
    mapUri: String(f.mapUri ?? '').trim(),
  }));
const floorIds = new Set(floors.map((f) => f.id));

// Deduplicate room IDs while keeping valid floor references
const seenRooms = new Set();
const rooms = [];
for (const r of rawRooms) {
  const id = String(r.code).trim();
  const floorId = String(r.floorCode).trim();
  const name = String(r.name).trim();
  if (!id || !name || !floorIds.has(floorId) || seenRooms.has(id)) continue;
  seenRooms.add(id);
  rooms.push({ id, name, floorId });
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify({ streets, buildings, floors, rooms }));
const sizeKb = Math.round(fs.statSync(outFile).size / 1024);
console.log(
  `Imported Roomfinder seed (${sizeKb} KB): ${streets.length} streets, ${buildings.length} buildings, ${floors.length} floors, ${rooms.length} rooms.`
);
