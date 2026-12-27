/**
 * Links into LMU's official Roomfinder, shared by the room search (roomfinderRepo.ts) and its link check
 * (scripts/check-roomfinder.mjs). The links keep the old format (`index.html#/building/<bw…>/map`, with `?room=` or
 * `?level=`): the new Roomfinder of December 2026 translates it with its table data/redirects.json, so a room it knows
 * opens the room's page and every other link the building's page (checked in a browser on 2026-12-17). It uses the
 * buildingCode (`bw...`), never the buildingPartId (`bt...`).
 */

export const OFFICIAL_ROOMFINDER_START = 'https://www.lmu.de/raumfinder/';

/**
 * Buildings of the seed that the new Roomfinder no longer lists (its data/buildings/<bw…>.json answers 404 and an old
 * link shows "Not found", 2026-12-17): Leopoldstr. 30 and Lindwurmstr. 23. Their links open the Roomfinder's start
 * page. The link check fails when a building here is listed again or another one is no longer listed.
 */
export const OFFICIAL_ROOMFINDER_UNLISTED: ReadonlySet<string> = new Set(['bw0580', 'bw1640']);

/** Builds the official LMU Roomfinder map link for a building using its `bw...` buildingCode. */
export function buildOfficialBuildingRoomfinderUrl(buildingCode: string): string {
  if (OFFICIAL_ROOMFINDER_UNLISTED.has(buildingCode)) return OFFICIAL_ROOMFINDER_START;
  return `${OFFICIAL_ROOMFINDER_START}index.html#/building/${encodeURIComponent(buildingCode)}/map`;
}

/**
 * Builds the official LMU Roomfinder link for a room using the `bw...` buildingCode. LMU's old floor list kept one floor
 * per plan file and building, the one with the smallest id (it matched all 19 left-out floors on 2026-12-02); a room on
 * a left-out floor, 666 rooms such as Ludwigstr. 31 RG's, opened the old app without a map. Its link therefore names the
 * listed floor with the same plan (`?level=`), and every other room is linked directly (`?room=`).
 */
export function buildOfficialRoomfinderUrl(buildingCode: string, roomId: string, floorId: string, planFloorId: string): string {
  const building = buildOfficialBuildingRoomfinderUrl(buildingCode);
  if (building === OFFICIAL_ROOMFINDER_START) return building;
  if (planFloorId !== floorId) return `${building}?level=${encodeURIComponent(planFloorId)}`;
  return `${building}?room=${encodeURIComponent(roomId)}`;
}
