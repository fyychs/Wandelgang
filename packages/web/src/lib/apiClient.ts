/**
 * Typed REST API client with Zod edge validation (S39) and device-local offline fallback cache (S35, S38).
 * Server data is never copied into Zustand; views read directly from this query layer.
 */
import type { z } from 'zod';
import {
  BuildingDetailSchema,
  CampusOverviewResponseSchema,
  DishUpcomingResponseSchema,
  HealthResponseSchema,
  LibrariesResponseSchema,
  MensaListResponseSchema,
  RoomfinderBuildingsResponseSchema,
  RoomSearchResponseSchema,
  TimelineResponseSchema,
  type BuildingDetail,
  type CampusOverviewResponse,
  type DishUpcomingResponse,
  type HealthResponse,
  type LibrariesResponse,
  type MensaListResponse,
  type RoomfinderBuildingsResponse,
  type RoomSearchResponse,
  type TimelineResponse,
} from '@wandelgang/shared';

export type ApiResult<T> = { ok: true; data: T; fromCache: boolean; cachedAt: string | null } | { ok: false; error: string };

const CACHE_PREFIX = 'wandelgang_cache_v1:';

interface CacheEnvelope {
  savedAt: string;
  payload: unknown;
}

function readCached<T>(key: string, schema: z.ZodType<T>): { data: T; savedAt: string } | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const envelope = JSON.parse(raw) as Partial<CacheEnvelope>;
    if (typeof envelope.savedAt !== 'string') return null;
    const parsed = schema.safeParse(envelope.payload);
    if (!parsed.success) return null;
    return { data: parsed.data, savedAt: envelope.savedAt };
  } catch {
    return null;
  }
}

function writeCached(key: string, payload: unknown): void {
  try {
    const envelope: CacheEnvelope = { savedAt: new Date().toISOString(), payload };
    localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(envelope));
  } catch {
    // Ignore storage quota errors; live responses continue working without local cache.
  }
}

/**
 * How long a request may wait for the server before the stored copy is shown. Without a limit, a server that accepted the
 * request and never answered (a hanging proxy, a stalled container) kept the screen loading for good, although the device
 * held a copy to show. The server answers in well under a second; 15 s leaves room for a slow mobile connection.
 */
export const API_TIMEOUT_MS = 15_000;

/** A signal that ends at the caller's abort or after API_TIMEOUT_MS, whichever comes first, and its cleanup. */
function limitedSignal(signal: AbortSignal | undefined): { signal: AbortSignal; done: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('The server did not answer in time.', 'TimeoutError')), API_TIMEOUT_MS);
  const forward = (): void => controller.abort(signal?.reason);
  if (signal?.aborted) forward();
  else signal?.addEventListener('abort', forward, { once: true });
  return {
    signal: controller.signal,
    done: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', forward);
    },
  };
}

async function fetchValidated<T>(
  url: string,
  schema: z.ZodType<T>,
  cacheKey?: string,
  signal?: AbortSignal,
  cacheMode?: RequestCache
): Promise<ApiResult<T>> {
  const limited = limitedSignal(signal);
  try {
    const init: RequestInit = {
      headers: { Accept: 'application/json' },
      signal: limited.signal,
      ...(cacheMode ? { cache: cacheMode } : {}),
    };
    const response = await fetch(url, init);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const raw: unknown = await response.json();
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: 'Unexpected data format from server.' };
    }
    if (cacheKey) {
      writeCached(cacheKey, parsed.data);
    }
    return { ok: true, data: parsed.data, fromCache: false, cachedAt: null };
  } catch (err) {
    // The caller's own abort (a screen left) is no failure; the time limit falls through to the stored copy
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      return { ok: false, error: 'aborted' };
    }
    if (cacheKey) {
      const cached = readCached(cacheKey, schema);
      if (cached) {
        return { ok: true, data: cached.data, fromCache: true, cachedAt: cached.savedAt };
      }
    }
    const detail = err instanceof Error ? err.message : 'Network unavailable';
    return { ok: false, error: detail };
  } finally {
    limited.done();
  }
}

export function fetchMensa(signal?: AbortSignal): Promise<ApiResult<MensaListResponse>> {
  return fetchValidated('/api/mensa', MensaListResponseSchema, 'mensa', signal);
}

export function fetchUpcomingDishDates(query: string, signal?: AbortSignal): Promise<ApiResult<DishUpcomingResponse>> {
  return fetchValidated(
    `/api/mensa/dishes/upcoming?q=${encodeURIComponent(query)}&limit=15`,
    DishUpcomingResponseSchema,
    undefined,
    signal
  );
}

export function fetchBuildings(signal?: AbortSignal): Promise<ApiResult<RoomfinderBuildingsResponse>> {
  return fetchValidated('/api/rooms/buildings', RoomfinderBuildingsResponseSchema, 'rooms_buildings', signal);
}

export function fetchBuildingDetail(buildingId: string, signal?: AbortSignal): Promise<ApiResult<BuildingDetail>> {
  return fetchValidated(`/api/rooms/buildings/${encodeURIComponent(buildingId)}`, BuildingDetailSchema, `building_${buildingId}`, signal);
}

export function searchRooms(query: string, signal?: AbortSignal): Promise<ApiResult<RoomSearchResponse>> {
  return fetchValidated(`/api/rooms/search?q=${encodeURIComponent(query)}&limit=30`, RoomSearchResponseSchema, undefined, signal);
}

export function fetchLibraries(signal?: AbortSignal): Promise<ApiResult<LibrariesResponse>> {
  return fetchValidated('/api/libraries', LibrariesResponseSchema, 'libraries', signal);
}

export function fetchTimeline(signal?: AbortSignal): Promise<ApiResult<TimelineResponse>> {
  return fetchValidated('/api/timeline', TimelineResponseSchema, 'timeline', signal);
}

export function fetchCampus(signal?: AbortSignal): Promise<ApiResult<CampusOverviewResponse>> {
  return fetchValidated('/api/campus', CampusOverviewResponseSchema, 'campus', signal);
}

export function fetchHealth(signal?: AbortSignal): Promise<ApiResult<HealthResponse>> {
  return fetchValidated('/api/health', HealthResponseSchema, undefined, signal, 'no-store');
}

/** Clears cached API snapshots stored on this device. */
export function clearLocalApiCache(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(CACHE_PREFIX)) keys.push(key);
    }
    for (const key of keys) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage restriction.
  }
}
