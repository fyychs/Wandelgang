/**
 * Web update detection and hard reload for the shared update notice (S48, AMSY components/Aktualisierung).
 * Compares `/api/health` against `__APP_VERSION__` at start, on reconnect, when a long-open PWA tab becomes visible
 * or ticks its interval, and when a lazily loaded chunk is missing. Never reloads automatically; Reload checks that the
 * server answers, then unregisters the service worker, clears cache storage, and navigates with a fresh cache-busting
 * query parameter.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { isNewerVersion, normalizeVersionLabel, type HealthResponse } from '@wandelgang/shared';
import { fetchHealth, type ApiResult } from './apiClient.ts';

export const DISMISSED_UPDATE_KEY = 'wandelgang_dismissed_update_v1';
export const DEFAULT_CHECK_INTERVAL_MS = 60_000;

const CHUNK_ERROR_PATTERNS = [
  /ChunkLoadError/i,
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /error loading dynamically imported module/i,
  /Unable to preload CSS/i,
];

/** Returns true when an error or rejection reason indicates a stale lazy-loaded chunk from an older build. */
export function isChunkLoadFailure(reason: unknown): boolean {
  if (typeof reason === 'string') {
    return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(reason));
  }
  if (reason instanceof Error) {
    return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(reason.name) || pattern.test(reason.message));
  }
  if (typeof reason === 'object' && reason !== null && 'message' in reason && typeof reason.message === 'string') {
    const message = reason.message;
    return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(message));
  }
  return false;
}

function readDismissedVersion(): string | null {
  try {
    const stored = sessionStorage.getItem(DISMISSED_UPDATE_KEY);
    return stored && stored.trim().length > 0 ? stored.trim() : null;
  } catch {
    return null;
  }
}

function writeDismissedVersion(version: string): void {
  try {
    sessionStorage.setItem(DISMISSED_UPDATE_KEY, version);
  } catch {
    // Best effort: in restricted storage modes the notice still closes for the current view state.
  }
}

async function clearServiceWorkersAndCaches(): Promise<void> {
  try {
    if ('serviceWorker' in navigator && typeof navigator.serviceWorker.getRegistrations === 'function') {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.allSettled(registrations.map((registration) => registration.unregister()));
    }
    if ('caches' in window && typeof window.caches.keys === 'function') {
      const keys = await window.caches.keys();
      await Promise.allSettled(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // Proceed to navigation reload even if browser storage or service-worker APIs are restricted.
  }
}

/** Whether the server answers now: the notice can stay open while the connection drops. */
async function serverReachable(): Promise<boolean> {
  try {
    return (await fetch('/api/health', { cache: 'no-store' })).ok;
  } catch {
    return false;
  }
}

/**
 * Unregisters active service workers, clears Cache Storage, and reloads the current URL with a fresh parameter. Without
 * a server it does nothing and returns false: clearing first would leave the device with neither the old app nor the new.
 */
export async function performHardReload(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!(await serverReachable())) return false;
  await clearServiceWorkersAndCaches();

  try {
    const url = new URL(window.location.href);
    url.searchParams.set('_v', Date.now().toString());
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
  return true;
}

export interface AppUpdateOptions {
  clientVersion?: string;
  checkHealth?: (signal?: AbortSignal) => Promise<ApiResult<HealthResponse>>;
  intervalMs?: number;
  reloadPage?: () => Promise<boolean>;
}

export interface AppUpdateState {
  availableVersion: string | null;
  leaving: boolean;
  isReloading: boolean;
  reload: () => Promise<void>;
  dismiss: () => void;
  onExitAnimationEnd: () => void;
}

function shouldShowVersion(serverVersion: string, clientVersion: string): string | null {
  if (!isNewerVersion(serverVersion, clientVersion)) return null;
  const normalized = normalizeVersionLabel(serverVersion);
  const dismissed = readDismissedVersion();
  // Dismissed versions stay hidden for the current session; a strictly newer release appears immediately.
  if (dismissed && !isNewerVersion(normalized, dismissed)) return null;
  return normalized;
}

/** Tracks whether the server runs a strictly newer version than the loaded client bundle (S48). */
export function useAppUpdate(options: AppUpdateOptions = {}): AppUpdateState {
  const clientVersion = options.clientVersion ?? __APP_VERSION__;
  const checkHealth = options.checkHealth ?? fetchHealth;
  const intervalMs = options.intervalMs ?? DEFAULT_CHECK_INTERVAL_MS;
  const reloadPage = options.reloadPage ?? performHardReload;

  const [availableVersion, setAvailableVersion] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<boolean>(false);
  const [isReloading, setIsReloading] = useState<boolean>(false);

  const inFlightRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const leavingRef = useRef<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);

  const runCheck = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const result = await checkHealth(controller.signal);
      if (!mountedRef.current || !result.ok) return;
      const next = shouldShowVersion(result.data.version, clientVersion);
      if (next) {
        leavingRef.current = false;
        setLeaving(false);
        setAvailableVersion(next);
      } else if (!leavingRef.current) {
        setAvailableVersion(null);
      }
    } finally {
      inFlightRef.current = false;
      if (abortRef.current === controller) abortRef.current = null;
    }
  }, [checkHealth, clientVersion]);

  useEffect(() => {
    mountedRef.current = true;
    void runCheck();

    const triggerCheck = (): void => {
      void runCheck();
    };
    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'visible') triggerCheck();
    };
    const onPreloadError = (event: Event): void => {
      event.preventDefault();
      triggerCheck();
    };
    const onError = (event: ErrorEvent): void => {
      if (isChunkLoadFailure(event.error ?? event.message)) triggerCheck();
    };
    const onRejection = (event: PromiseRejectionEvent): void => {
      if (isChunkLoadFailure(event.reason)) triggerCheck();
    };

    window.addEventListener('online', triggerCheck);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('vite:preloadError', onPreloadError);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);

    const timer =
      intervalMs > 0
        ? window.setInterval(() => {
            if (document.visibilityState === 'visible' && navigator.onLine !== false) triggerCheck();
          }, intervalMs)
        : null;

    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      window.removeEventListener('online', triggerCheck);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('vite:preloadError', onPreloadError);
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      if (timer !== null) window.clearInterval(timer);
    };
  }, [intervalMs, runCheck]);

  const reload = useCallback(async () => {
    setIsReloading(true);
    // Stays in the reloading state while the page leaves; without a server the notice is ready to be tried again
    if (!(await reloadPage())) setIsReloading(false);
  }, [reloadPage]);

  const dismiss = useCallback(() => {
    if (!availableVersion) return;
    writeDismissedVersion(availableVersion);
    leavingRef.current = true;
    setLeaving(true);
  }, [availableVersion]);

  const onExitAnimationEnd = useCallback(() => {
    if (!leavingRef.current) return;
    leavingRef.current = false;
    setAvailableVersion(null);
    setLeaving(false);
  }, []);

  return { availableVersion, leaving, isReloading, reload, dismiss, onExitAnimationEnd };
}
