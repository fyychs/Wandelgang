/**
 * Minimal zero-dependency History API router for the seven top-level Wandelgang screens.
 * Supports browser back/forward navigation, direct URL deep links, and Roomfinder query handoff.
 */
import { useCallback, useSyncExternalStore } from 'react';
import { isRoomfinderEnabled } from './features.ts';

export type RouteId = 'home' | 'mensa' | 'rooms' | 'libraries' | 'timeline' | 'campus' | 'settings';

export interface RouteState {
  route: RouteId;
  query: string;
}

const PATH_TO_ROUTE: Readonly<Record<string, RouteId>> = {
  '/': 'home',
  '/mensa': 'mensa',
  '/rooms': 'rooms',
  '/libraries': 'libraries',
  '/timeline': 'timeline',
  '/campus': 'campus',
  '/settings': 'settings',
};

const ROUTE_TO_PATH: Readonly<Record<RouteId, string>> = {
  home: '/',
  mensa: '/mensa',
  rooms: '/rooms',
  libraries: '/libraries',
  timeline: '/timeline',
  campus: '/campus',
  settings: '/settings',
};

const routeListeners = new Set<() => void>();

function readLocationKey(): string {
  if (typeof window === 'undefined') return '/';
  return `${window.location.pathname}${window.location.search}`;
}

/** Parses a pathname + search string into a typed RouteState. */
export function parseLocation(locationKey: string): RouteState {
  const [rawPath = '/', rawSearch = ''] = locationKey.split('?');
  const cleanedPath = rawPath.length > 1 && rawPath.endsWith('/') ? rawPath.slice(0, -1) : rawPath;
  const route = PATH_TO_ROUTE[cleanedPath] ?? 'home';
  const params = new URLSearchParams(rawSearch);
  return { route, query: params.get('q') ?? '' };
}

/** Navigates via History API and notifies subscribed views. */
export function navigateTo(route: RouteId, query?: string): void {
  if (typeof window === 'undefined') return;
  const basePath = ROUTE_TO_PATH[route];
  const trimmed = query?.trim() ?? '';
  const target = trimmed.length > 0 ? `${basePath}?q=${encodeURIComponent(trimmed)}` : basePath;
  if (`${window.location.pathname}${window.location.search}` !== target) {
    window.history.pushState(null, '', target);
  }
  routeListeners.forEach((listener) => listener());
}

function subscribeRoute(onChange: () => void): () => void {
  routeListeners.add(onChange);
  window.addEventListener('popstate', onChange);
  return () => {
    routeListeners.delete(onChange);
    window.removeEventListener('popstate', onChange);
  };
}

/** Subscribes to the active route and returns a stable navigation helper. */
export function useRouter(): { route: RouteId; query: string; navigate: (route: RouteId, query?: string) => void } {
  const locationKey = useSyncExternalStore(subscribeRoute, readLocationKey, () => '/');
  const parsed = parseLocation(locationKey);
  // With the room search switched off, /rooms shows Home (the server answers it with 404 and noindex)
  const route = parsed.route === 'rooms' && !isRoomfinderEnabled() ? 'home' : parsed.route;
  const navigate = useCallback((route: RouteId, query?: string) => {
    navigateTo(route, query);
  }, []);
  return { route, query: parsed.query, navigate };
}
