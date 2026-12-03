#!/usr/bin/env node
/**
 * Checks against the live site, by hand or in the release run and never on a schedule, that the official LMU Roomfinder
 * still resolves the deep links Wandelgang builds (`index.html#/building/<bw…>/map?room=<id>`,
 * packages/server/src/db/roomfinderRepo.ts). The single-page app must still have that route and read `?room=`, and for
 * a sample of buildings its JSON must still know every floor and room the seed links to. LMU announced a new Roomfinder
 * on a new data model for late 2026; when it is out, run `npm run check:roomfinder -- --all` and work through the
 * Roomfinder note in docs/HANDOFF.md.
 *
 * Exit codes: 0 every sampled link resolves, 1 something no longer resolves, 75 the site could not be reached.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const BASE = 'https://www.lmu.de/raumfinder/';
const SAMPLE_SIZE = 8;
const TIMEOUT_MS = 15_000;
// The app's own links depend on these pieces of the official app (AngularJS routes in build.js, 2026-12-02)
const REQUIRED_APP_CODE = [
  { needle: 'when("/building/:id/map"', meaning: 'the route #/building/<bw…>/map' },
  { needle: 'search().room', meaning: 'the ?room=<id> parameter' },
  { needle: 'search().level', meaning: 'the ?level=<floor id> parameter' },
];

/** Groups the seed by official building code (`bw…`): the floors and rooms a deep link to that building can name. */
export function groupSeedByBuildingCode(seed) {
  const codeByPart = new Map(seed.buildings.map((b) => [b.id, b.buildingCode]));
  const groups = new Map();
  const groupFor = (code) => {
    if (!groups.has(code)) groups.set(code, { floors: new Map(), rooms: new Map() });
    return groups.get(code);
  };
  const codeByFloor = new Map();
  for (const floor of seed.floors) {
    const code = codeByPart.get(floor.buildingPartId);
    if (!code) continue;
    codeByFloor.set(floor.id, code);
    groupFor(code).floors.set(floor.id, { partId: floor.buildingPartId, mapUri: floor.mapUri });
  }
  for (const room of seed.rooms) {
    const code = codeByFloor.get(room.floorId);
    if (code) groupFor(code).rooms.set(room.id, room.floorId);
  }
  return groups;
}

/** Picks an evenly spread, stable sample of building codes, so each run looks at the same buildings. */
export function sampleCodes(codes, size) {
  const sorted = [...codes].sort();
  if (sorted.length <= size) return sorted;
  return Array.from({ length: size }, (_, i) => sorted[Math.floor((i * sorted.length) / size)]);
}

/**
 * Compares one building of the seed with the official JSON (`json/uniqueBuildingParts/<bw>.json`, keyed by floor, and
 * `json/rooms/<bw>.json`, keyed by room). A seed floor or room the official data lacks is a broken link; rooms only
 * the official data has mean the seed is older, which the summary counts but does not fail on.
 *
 * The official floor list keeps one floor per plan file, the one with the smallest id: a part that shares its plans
 * with another part of the same building is left out, also under another level name (Ludwigstr. 31 RG with Ludwigstr.
 * 31; a mezzanine "EG Z" on the ground floor's plan). A deep link to a room there opened the official app without a map
 * (2026-12-02), so the app links such rooms to the listed floor with their plan (`?level=`, buildOfficialRoomfinderUrl
 * in packages/server/src/db/roomfinderRepo.ts). The check applies the same rule: every floor's plan floor must be listed.
 */
export function compareBuilding(code, group, officialFloors, officialRooms) {
  const problems = [];
  const shared = [];
  const planFloorByPlan = new Map();
  for (const floorId of [...group.floors.keys()].sort()) {
    const { mapUri } = group.floors.get(floorId);
    if (!planFloorByPlan.has(mapUri)) planFloorByPlan.set(mapUri, floorId);
  }
  for (const [floorId, floor] of group.floors) {
    const planFloorId = planFloorByPlan.get(floor.mapUri);
    const listed = officialFloors[planFloorId];
    if (planFloorId !== floorId) shared.push(floorId);
    if (!listed)
      problems.push(
        planFloorId === floorId ? `${code}: floor ${floorId} is gone` : `${code}: floor ${floorId} links to ${planFloorId}, which is gone`
      );
    else if (planFloorId === floorId && listed.buildingPart !== floor.partId)
      problems.push(`${code}: floor ${floorId} moved to ${listed.buildingPart}`);
  }
  const missingRooms = [...group.rooms.keys()].filter((roomId) => !officialRooms[roomId]);
  if (missingRooms.length > 0) {
    problems.push(`${code}: ${missingRooms.length} of ${group.rooms.size} rooms are gone (${missingRooms.slice(0, 3).join(', ')})`);
  }
  const newRooms = Object.keys(officialRooms).filter((roomId) => !group.rooms.has(roomId)).length;
  return { problems, newRooms, shared };
}

/** Finds the pieces of the official app that the deep links rely on and that its code no longer contains. */
export function missingAppCode(appCode) {
  return REQUIRED_APP_CODE.filter(({ needle }) => !appCode.includes(needle)).map(
    ({ meaning }) => `the official app no longer has ${meaning}`
  );
}

class Unreachable extends Error {}

async function fetchText(url, userAgent) {
  let res;
  try {
    res = await fetch(url, { headers: { 'User-Agent': userAgent }, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'follow' });
  } catch (error) {
    throw new Unreachable(`${url}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (res.status >= 500) throw new Unreachable(`${url}: HTTP ${res.status}`);
  return { status: res.status, text: await res.text() };
}

async function fetchJson(url, userAgent) {
  const { status, text } = await fetchText(url, userAgent);
  if (status !== 200) return null;
  try {
    return JSON.parse(text);
  } catch {
    // A page that is no longer JSON (an HTML error or a new app's shell) means this link format is gone
    return null;
  }
}

async function main(args) {
  const version = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();
  const userAgent = `Wandelgang/${version} roomfinder link check (+https://github.com/fyychs/Wandelgang)`;
  const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/server/src/data/roomfinder.json'), 'utf8'));
  const groups = groupSeedByBuildingCode(seed);
  const codes = args.includes('--all') ? [...groups.keys()].sort() : sampleCodes(groups.keys(), SAMPLE_SIZE);

  const problems = [];
  const index = await fetchText(`${BASE}index.html`, userAgent);
  if (index.status !== 200) problems.push(`index.html answers HTTP ${index.status}`);
  const app = await fetchText(`${BASE}build.js`, userAgent);
  problems.push(...(app.status === 200 ? missingAppCode(app.text) : [`build.js answers HTTP ${app.status}`]));

  let newRooms = 0;
  let rooms = 0;
  const shared = [];
  for (const code of codes) {
    const group = groups.get(code);
    const [floors, officialRooms] = await Promise.all([
      fetchJson(`${BASE}json/uniqueBuildingParts/${code}.json`, userAgent),
      fetchJson(`${BASE}json/rooms/${code}.json`, userAgent),
    ]);
    if (!floors || !officialRooms) {
      problems.push(`${code}: the official building data is gone`);
      continue;
    }
    const result = compareBuilding(code, group, floors, officialRooms);
    problems.push(...result.problems);
    newRooms += result.newRooms;
    shared.push(...result.shared.map((floorId) => `${code}/${floorId}`));
    rooms += group.rooms.size;
  }

  console.log(`Checked ${codes.length} of ${groups.size} buildings (${rooms} rooms) against the official Roomfinder.`);
  if (shared.length > 0) {
    console.log(`Floors linked to the listed floor with their plan (?level=): ${shared.join(', ')}.`);
  }
  if (newRooms > 0) console.log(`The official data has ${newRooms} rooms the seed lacks; the seed is older, its links still work.`);
  if (problems.length === 0) {
    console.log('Every checked deep link resolves.');
    return 0;
  }
  for (const problem of problems) console.log(`- ${problem}`);
  console.log(
    'Links no longer resolve: see the Roomfinder note in docs/HANDOFF.md, and ROOMFINDER_ENABLED=false turns the room search off.'
  );
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) => {
      if (error instanceof Unreachable) {
        console.error(`The official Roomfinder could not be reached: ${error.message}`);
        process.exit(75);
      }
      throw error;
    }
  );
}
