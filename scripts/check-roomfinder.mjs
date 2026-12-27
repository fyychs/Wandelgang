#!/usr/bin/env node
/**
 * Checks against the live site, by hand or in the release run and never on a schedule, that LMU's official Roomfinder
 * still resolves the links Wandelgang builds (`index.html#/building/<bw…>/map` with `?room=` or `?level=`,
 * packages/server/src/db/officialRoomfinder.ts). The new Roomfinder of December 2026 translates such old links with its
 * table data/redirects.json: a room the table knows opens the room's page, every other link the building's page, and a
 * building it does not list shows "Not found" (seen in a browser on 2026-12-17). So the app's code must still do that
 * translation, and every building of the seed must be in its building list (data/index.json), except the ones the app
 * links to the start page (OFFICIAL_ROOMFINDER_UNLISTED), which must still be missing. Two requests cover all buildings.
 *
 * Exit codes: 0 every link opens a page of its room or building, 1 something no longer resolves, 75 the site could not be
 * reached.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { OFFICIAL_ROOMFINDER_START, OFFICIAL_ROOMFINDER_UNLISTED } from '../packages/server/src/db/officialRoomfinder.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const TIMEOUT_MS = 15_000;
// The pieces of the new app's code (assets/index-*.js, 2026-12-17) that translate an old link: it loads the redirect
// table, reads ?room= and ?level= from the hash, and opens /gebaeude/... routes
const REQUIRED_APP_CODE = [
  { needle: 'data/redirects.json', meaning: 'the redirect table for old links' },
  { needle: 'get(`room`)', meaning: 'the ?room=<id> parameter of old links' },
  { needle: 'get(`level`)', meaning: 'the ?level=<floor id> parameter of old links' },
  { needle: '`/gebaeude/', meaning: 'the /gebaeude/ routes old links open' },
];
const APP_SCRIPT_RE = /<script[^>]+type="module"[^>]+src="([^"]+)"/;

/** Groups the seed by official building code (`bw…`): the floors and rooms a link to that building can name. */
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

/** The floor each floor links to: the one with the smallest id among the floors sharing its plan (officialRoomfinder.ts). */
function planFloors(group) {
  const planFloorByPlan = new Map();
  for (const floorId of [...group.floors.keys()].sort()) {
    const { mapUri } = group.floors.get(floorId);
    if (!planFloorByPlan.has(mapUri)) planFloorByPlan.set(mapUri, floorId);
  }
  return new Map([...group.floors].map(([floorId, floor]) => [floorId, planFloorByPlan.get(floor.mapUri)]));
}

/**
 * Compares one building of the seed with the new Roomfinder: whether it is listed (or, for an unlisted one, still
 * missing), and how many of its rooms open their own page (a `?room=` link the redirect table knows) or the building's.
 */
export function compareBuilding(code, group, redirectRooms, listedCodes) {
  const problems = [];
  const unlisted = OFFICIAL_ROOMFINDER_UNLISTED.has(code);
  if (!listedCodes.has(code)) {
    if (!unlisted) problems.push(`${code}: the official Roomfinder no longer lists this building (its links show "Not found")`);
    return { problems, roomPages: 0, buildingPages: 0, startPages: group.rooms.size };
  }
  if (unlisted) problems.push(`${code}: the official Roomfinder lists this building again; remove it from OFFICIAL_ROOMFINDER_UNLISTED`);
  const planFloorOf = planFloors(group);
  let roomPages = 0;
  for (const [roomId, floorId] of group.rooms) {
    if (planFloorOf.get(floorId) === floorId && Object.hasOwn(redirectRooms, roomId)) roomPages += 1;
  }
  return { problems, roomPages, buildingPages: group.rooms.size - roomPages, startPages: 0 };
}

/** Finds the pieces of the official app that the old links rely on and that its code no longer contains. */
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
    // A page that is no longer JSON (the app's HTML shell answers every unknown path) means the file is gone
    return null;
  }
}

async function appCodeProblems(userAgent) {
  const index = await fetchText(`${OFFICIAL_ROOMFINDER_START}index.html`, userAgent);
  if (index.status !== 200) return [`index.html answers HTTP ${index.status}`];
  const src = APP_SCRIPT_RE.exec(index.text)?.[1];
  if (!src) return ['index.html no longer loads the app as a module script'];
  const app = await fetchText(new URL(src, OFFICIAL_ROOMFINDER_START).href, userAgent);
  return app.status === 200 ? missingAppCode(app.text) : [`${src} answers HTTP ${app.status}`];
}

async function main() {
  const version = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();
  const userAgent = `Wandelgang/${version} roomfinder link check (+https://github.com/fyychs/Wandelgang)`;
  const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/server/src/data/roomfinder.json'), 'utf8'));
  const groups = groupSeedByBuildingCode(seed);

  const problems = await appCodeProblems(userAgent);
  const [redirects, index] = await Promise.all([
    fetchJson(`${OFFICIAL_ROOMFINDER_START}data/redirects.json`, userAgent),
    fetchJson(`${OFFICIAL_ROOMFINDER_START}data/index.json`, userAgent),
  ]);
  if (!redirects?.rooms || !Array.isArray(index?.buildings)) {
    problems.push('data/redirects.json or data/index.json is gone or has another shape');
  } else {
    const listedCodes = new Set(index.buildings.map((building) => building.id));
    const totals = { roomPages: 0, buildingPages: 0, startPages: 0 };
    for (const code of [...groups.keys()].sort()) {
      const result = compareBuilding(code, groups.get(code), redirects.rooms, listedCodes);
      problems.push(...result.problems);
      for (const key of Object.keys(totals)) totals[key] += result[key];
    }
    console.log(
      `Checked ${groups.size} buildings against the official Roomfinder: ${totals.roomPages} rooms open their own page, ` +
        `${totals.buildingPages} their building's page, ${totals.startPages} the start page ` +
        `(${[...OFFICIAL_ROOMFINDER_UNLISTED].join(', ')}, no longer listed).`
    );
  }
  if (problems.length === 0) {
    console.log('Every link opens a page of its room or building.');
    return 0;
  }
  for (const problem of problems) console.log(`- ${problem}`);
  console.log(
    'Links no longer resolve: see the Roomfinder note in docs/HANDOFF.md, and ROOMFINDER_ENABLED=false turns the room search off.'
  );
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().then(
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
