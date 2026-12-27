/**
 * The Roomfinder link check (scripts/check-roomfinder.mjs) without the network: the seed is grouped by official
 * building code; a building the new Roomfinder no longer lists fails unless the app links it to the start page, and one
 * on that list fails when it is listed again; rooms whose old link the redirect table knows open their own page, the rest
 * their building's; the official app must still translate old links.
 */
import { describe, expect, it } from 'vitest';

interface Floor {
  partId: string;
  mapUri: string;
}
interface Group {
  floors: Map<string, Floor>;
  rooms: Map<string, string>;
}
interface Seed {
  buildings: { id: string; buildingCode: string }[];
  floors: { id: string; buildingPartId: string; mapUri: string }[];
  rooms: { id: string; floorId: string }[];
}

// A plain module path keeps TypeScript from asking for declarations of the .mjs script; the shape is asserted here
const scriptPath = '../../scripts/check-roomfinder.mjs';
const check = (await import(scriptPath)) as {
  groupSeedByBuildingCode: (seed: Seed) => Map<string, Group>;
  compareBuilding: (
    code: string,
    group: Group,
    redirectRooms: Record<string, unknown>,
    listedCodes: Set<string>
  ) => { problems: string[]; roomPages: number; buildingPages: number; startPages: number };
  missingAppCode: (appCode: string) => string[];
};

// Two parts of one building (front and rear) sharing the ground floor plan, as Ludwigstr. 31 does
const seed: Seed = {
  buildings: [
    { id: 'bt0001', buildingCode: 'bw0001' },
    { id: 'bt0002', buildingCode: 'bw0001' },
  ],
  floors: [
    { id: 'g000100', buildingPartId: 'bt0001', mapUri: 'p_00.pdf' },
    { id: 'g000101', buildingPartId: 'bt0001', mapUri: 'p_01.pdf' },
    { id: 'g000200', buildingPartId: 'bt0002', mapUri: 'p_00.pdf' },
  ],
  rooms: [
    { id: 'r1', floorId: 'g000100' },
    { id: 'r2', floorId: 'g000101' },
    { id: 'r3', floorId: 'g000200' },
  ],
};

describe('Roomfinder link check', () => {
  const group = check.groupSeedByBuildingCode(seed).get('bw0001');

  it('groups every floor and room of all parts under the official building code', () => {
    expect([...(group?.floors.keys() ?? [])]).toEqual(['g000100', 'g000101', 'g000200']);
    expect([...(group?.rooms.keys() ?? [])]).toEqual(['r1', 'r2', 'r3']);
  });

  it('counts rooms that open their own page and rooms that open their building', () => {
    // r3 sits on the rear part's floor that shares the front's plan, so its link names the floor (?level=) and opens
    // the building; r2's id is not in the redirect table
    const result = check.compareBuilding('bw0001', group!, { r1: ['bw0001', 'eg', 'r1'], r3: ['bw0001', 'eg', 'r3'] }, new Set(['bw0001']));
    expect(result).toEqual({ problems: [], roomPages: 1, buildingPages: 2, startPages: 0 });
  });

  it('fails for a building the Roomfinder no longer lists', () => {
    const result = check.compareBuilding('bw0001', group!, {}, new Set(['bw0000']));
    expect(result.problems).toEqual(['bw0001: the official Roomfinder no longer lists this building (its links show "Not found")']);
  });

  it('accepts an unlisted building the app links to the start page, and fails when it is listed again', () => {
    const unlisted = check.compareBuilding('bw0580', group!, {}, new Set(['bw0001']));
    expect(unlisted).toEqual({ problems: [], roomPages: 0, buildingPages: 0, startPages: 3 });
    const listedAgain = check.compareBuilding('bw0580', group!, {}, new Set(['bw0580']));
    expect(listedAgain.problems).toEqual([
      'bw0580: the official Roomfinder lists this building again; remove it from OFFICIAL_ROOMFINDER_UNLISTED',
    ]);
  });

  it('requires the translation of old links in the official app', () => {
    const appCode = 'J6(`data/redirects.json`);let s=t.rooms[a.get(`room`)];let c=t.floors[a.get(`level`)];return `/gebaeude/${s[0]}`';
    expect(check.missingAppCode(appCode)).toEqual([]);
    expect(check.missingAppCode('a new app')).toEqual([
      'the official app no longer has the redirect table for old links',
      'the official app no longer has the ?room=<id> parameter of old links',
      'the official app no longer has the ?level=<floor id> parameter of old links',
      'the official app no longer has the /gebaeude/ routes old links open',
    ]);
  });
});
