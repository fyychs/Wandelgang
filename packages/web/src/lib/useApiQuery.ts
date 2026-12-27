/**
 * Minimal data-fetching hook with 400 ms delayed loading state (S35: avoid spinner flashes under 1 s)
 * and clean abort handling on unmount or refresh.
 */
import { useCallback, useEffect, useState } from 'react';
import type { ApiResult } from './apiClient.ts';

export interface QueryState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  showSpinner: boolean;
  fromCache: boolean;
  cachedAt: string | null;
  reload: () => void;
}

const SPINNER_DELAY_MS = 400;

/** Runs an async Zod-validated fetcher and exposes typed state plus manual reload. */
export function useApiQuery<T>(fetcher: (signal: AbortSignal) => Promise<ApiResult<T>>, depsKey: string): QueryState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [showSpinner, setShowSpinner] = useState<boolean>(false);
  const [fromCache, setFromCache] = useState<boolean>(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);

  const reload = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let settled = false;
    setLoading(true);
    setError(null);
    setShowSpinner(false);

    const spinnerTimer = window.setTimeout(() => {
      if (!settled) setShowSpinner(true);
    }, SPINNER_DELAY_MS);

    void fetcher(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      settled = true;
      window.clearTimeout(spinnerTimer);
      setLoading(false);
      setShowSpinner(false);
      if (result.ok) {
        setData(result.data);
        setFromCache(result.fromCache);
        setCachedAt(result.cachedAt);
        setError(null);
      } else if (result.error !== 'aborted') {
        setError(result.error);
      }
    });

    return () => {
      settled = true;
      window.clearTimeout(spinnerTimer);
      controller.abort();
    };
    // depsKey captures the caller's explicit query key cleanly without re-creating callbacks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depsKey, reloadTick]);

  return { data, error, loading, showSpinner, fromCache, cachedAt, reload };
}
