/**
 * Map areas derived from the buildings (campusAreas.ts): every Roomfinder building lands in one of the seven areas,
 * and a fitted view holds all of an area's buildings while one zoom step closer would not.
 */
import { describe, expect, it } from 'vitest';
import roomfinder from '../../packages/server/src/data/roomfinder.json';
import { fitView, groupByArea, latLngToWorldPx, nearestArea } from '../../packages/web/src/features/rooms/campusAreas.ts';

const points = (roomfinder as { buildings: { lat: number; lng: number }[] }).buildings.map((b) => ({ lat: b.lat, lng: b.lng }));
const SIZE = { width: 640, height: 420 };
const OPTIONS = { minZoom: 11, maxZoom: 17, paddingPx: 32 };

function fits(group: { lat: number; lng: number }[], center: { lat: number; lng: number }, zoom: number): boolean {
  const c = latLngToWorldPx(center.lat, center.lng, zoom);
  return group.every((point) => {
    const p = latLngToWorldPx(point.lat, point.lng, zoom);
    return (
      Math.abs(p.x - c.x) <= SIZE.width / 2 - OPTIONS.paddingPx + 0.5 && Math.abs(p.y - c.y) <= SIZE.height / 2 - OPTIONS.paddingPx + 0.5
    );
  });
}

describe('campus map areas', () => {
  it('puts every LMU building into one of the seven areas', () => {
    const groups = groupByArea(points);
    expect([...groups.keys()]).toEqual([
      'center',
      'medicine',
      'grosshadern',
      'english-garden',
      'schwabing',
      'freimann',
      'oberschleissheim',
    ]);
    expect([...groups.values()].reduce((sum, group) => sum + group.length, 0)).toBe(points.length);
    expect(groups.get('medicine')?.length).toBe(15);
    expect(nearestArea({ lat: 48.15085, lng: 11.58025 })).toBe('center');
  });

  it('fits each area, and all buildings together, as closely as the map allows', () => {
    const groups = [...groupByArea(points).values(), points];
    for (const group of groups) {
      const view = fitView(group, SIZE, OPTIONS) ?? { center: { lat: 0, lng: 0 }, zoom: -1 };
      expect(view.zoom).toBeGreaterThanOrEqual(OPTIONS.minZoom);
      expect(fits(group, view.center, view.zoom)).toBe(true);
      // One step closer would cut a building off, unless the view is already at the closest zoom
      const closerAlsoFits = view.zoom < OPTIONS.maxZoom && fits(group, view.center, view.zoom + 1);
      expect(closerAlsoFits).toBe(false);
    }
    expect(fitView([], SIZE, OPTIONS)).toBeNull();
  });
});
