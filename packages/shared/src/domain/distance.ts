/**
 * Pure geographic distance helpers using the Haversine formula on WGS84 coordinates.
 */
import type { Coordinates } from '../schemas/common.ts';

const EARTH_RADIUS_KM = 6371;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Computes great-circle distance in kilometers between two coordinate pairs. */
export function haversineKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  const clamped = Math.min(1, Math.max(0, h));
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(clamped));
}

/** Sorts located items by ascending distance from an origin; items without coordinates sort last. */
export function sortByDistance<T extends { coordinates: Coordinates | null }>(items: readonly T[], origin: Coordinates): T[] {
  return [...items].sort((a, b) => {
    const da = a.coordinates ? haversineKm(origin, a.coordinates) : Number.POSITIVE_INFINITY;
    const db = b.coordinates ? haversineKm(origin, b.coordinates) : Number.POSITIVE_INFINITY;
    return da - db;
  });
}
