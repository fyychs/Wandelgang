/**
 * Areas of the campus map, derived from the buildings themselves. LMU has buildings in seven places (Roomfinder data,
 * 2026-12-01: 65, 15, 14, 4, 2, 2 and 2 buildings); every building belongs to the nearest of these anchors, and an
 * area's view is fitted to its buildings. A new building so lands in the right area without editing a preset, and an
 * area without buildings is not offered. Also holds the Web Mercator projection the map draws with.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

export type CampusAreaId = 'center' | 'medicine' | 'grosshadern' | 'english-garden' | 'schwabing' | 'freimann' | 'oberschleissheim';

/** Anchors near each group's middle, in the order the map offers them (by number of buildings). */
const AREA_ANCHORS: readonly (LatLng & { id: CampusAreaId })[] = [
  // Centre a little south-west of the buildings' mean, so the Kunstareal (Katharina-von-Bora-Str., 1.1 km) stays in it
  { id: 'center', lat: 48.15, lng: 11.579 },
  { id: 'medicine', lat: 48.134, lng: 11.5598 },
  { id: 'grosshadern', lat: 48.1121, lng: 11.4626 },
  { id: 'english-garden', lat: 48.1464, lng: 11.6019 },
  { id: 'schwabing', lat: 48.1607, lng: 11.5632 },
  { id: 'freimann', lat: 48.1945, lng: 11.6111 },
  { id: 'oberschleissheim', lat: 48.2462, lng: 11.5515 },
];

export const TILE_SIZE = 256;

export function latLngToWorldPx(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * 2 ** zoom;
  const x = ((lng + 180) / 360) * scale;
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const clampedSin = Math.max(-0.9999, Math.min(0.9999, sinLat));
  const y = (0.5 - Math.log((1 + clampedSin) / (1 - clampedSin)) / (4 * Math.PI)) * scale;
  return { x, y };
}

export function worldPxToLatLng(x: number, y: number, zoom: number): LatLng {
  const scale = TILE_SIZE * 2 ** zoom;
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lng };
}

/** The area whose anchor is nearest (distances in kilometres, longitude scaled for Munich's latitude). */
export function nearestArea(point: LatLng): CampusAreaId {
  let best: CampusAreaId = 'center';
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const anchor of AREA_ANCHORS) {
    const distance = Math.hypot((point.lat - anchor.lat) * 111, (point.lng - anchor.lng) * 74);
    if (distance < bestDistance) {
      best = anchor.id;
      bestDistance = distance;
    }
  }
  return best;
}

/** The buildings of each area that has any, in the anchors' order. */
export function groupByArea(points: readonly LatLng[]): Map<CampusAreaId, LatLng[]> {
  const groups = new Map<CampusAreaId, LatLng[]>(AREA_ANCHORS.map((anchor) => [anchor.id, []]));
  for (const point of points) groups.get(nearestArea(point))?.push(point);
  for (const [id, members] of groups) if (members.length === 0) groups.delete(id);
  return groups;
}

/** The closest whole zoom at which every point fits into the map with the padding kept free, and its centre. */
export function fitView(
  points: readonly LatLng[],
  size: { width: number; height: number },
  options: { minZoom: number; maxZoom: number; paddingPx: number }
): { center: LatLng; zoom: number } | null {
  if (points.length === 0) return null;
  const world = points.map((point) => latLngToWorldPx(point.lat, point.lng, 0));
  const minX = Math.min(...world.map((p) => p.x));
  const maxX = Math.max(...world.map((p) => p.x));
  const minY = Math.min(...world.map((p) => p.y));
  const maxY = Math.max(...world.map((p) => p.y));
  const center = worldPxToLatLng((minX + maxX) / 2, (minY + maxY) / 2, 0);
  const usableWidth = Math.max(1, size.width - 2 * options.paddingPx);
  const usableHeight = Math.max(1, size.height - 2 * options.paddingPx);
  for (let zoom = options.maxZoom; zoom > options.minZoom; zoom -= 1) {
    const scale = 2 ** zoom;
    if ((maxX - minX) * scale <= usableWidth && (maxY - minY) * scale <= usableHeight) return { center, zoom };
  }
  return { center, zoom: options.minZoom };
}
