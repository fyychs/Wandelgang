/**
 * The Roomfinder link check (scripts/check-roomfinder.mjs) without the network: the seed is grouped by official
 * building code, a floor or room the official data lacks is reported, a floor that shares another part's plan must link
 * to a listed floor with that plan, and the official app must still carry the route and the parameters the links use.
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
  sampleCodes: (codes: Iterable<string>, size: number) => string[];
  compareBuilding: (
    code: string,
    group: Group,
    officialFloors: Record<string, { buildingPart: string; mapUri: string }>,
    officialRooms: Record<string, unknown>
  ) => { problems: string[]; newRooms: number; shared: string[] };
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

  it('passes when the official data knows every floor and room, notes shared floors, and counts newer rooms', () => {
    const floors = { g000100: { buildingPart: 'bt0001', mapUri: 'p_00.pdf' }, g000101: { buildingPart: 'bt0001', mapUri: 'p_01.pdf' } };
    const result = check.compareBuilding('bw0001', group!, floors, { r1: {}, r2: {}, r3: {}, r4: {} });
    expect(result).toEqual({ problems: [], newRooms: 1, shared: ['g000200'] });
  });

  it('reports floors and rooms that are gone and floors that moved to another part', () => {
    const floors = { g000100: { buildingPart: 'bt0009', mapUri: 'p_00.pdf' } };
    const result = check.compareBuilding('bw0001', group!, floors, { r1: {} });
    expect(result.problems).toEqual([
      'bw0001: floor g000100 moved to bt0009',
      'bw0001: floor g000101 is gone',
      'bw0001: 2 of 3 rooms are gone (r2, r3)',
    ]);
  });

  it('fails when the listed floor a shared floor links to (?level=) is gone', () => {
    const floors = { g000101: { buildingPart: 'bt0001', mapUri: 'p_01.pdf' }, g000200: { buildingPart: 'bt0002', mapUri: 'p_00.pdf' } };
    const result = check.compareBuilding('bw0001', group!, floors, { r1: {}, r2: {}, r3: {} });
    expect(result.problems).toEqual(['bw0001: floor g000100 is gone', 'bw0001: floor g000200 links to g000100, which is gone']);
  });

  it('samples the same evenly spread buildings each run', () => {
    const codes = Array.from({ length: 20 }, (_, i) => `bw${String(i).padStart(4, '0')}`).reverse();
    expect(check.sampleCodes(codes, 4)).toEqual(['bw0000', 'bw0005', 'bw0010', 'bw0015']);
    expect(check.sampleCodes(['bw0002', 'bw0001'], 8)).toEqual(['bw0001', 'bw0002']);
  });

  it('requires the official route and the room and level parameters the deep links use', () => {
    const appCode = '$routeProvider.when("/building/:id/map",{}); if (n.search().room) a(); else if (n.search().level) b();';
    expect(check.missingAppCode(appCode)).toEqual([]);
    expect(check.missingAppCode('a new app')).toEqual([
      'the official app no longer has the route #/building/<bw…>/map',
      'the official app no longer has the ?room=<id> parameter',
      'the official app no longer has the ?level=<floor id> parameter',
    ]);
  });
});
