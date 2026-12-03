/**
 * Storage persistence and install-state helpers for the device-local data (S16, S38).
 *
 * `requestPersistentStorage` asks the browser (StorageManager API, Safari 17+, Chrome, Firefox)
 * to mark the origin's site storage persistent so it is not evicted under storage pressure.
 * It does NOT exempt a Safari tab from ITP's 7-day no-interaction cap — WebKit's exemption
 * applies to Home Screen web apps only, which is why the install notice exists as well.
 */

interface StandaloneNavigator extends Navigator {
  /** Legacy iOS Safari flag, true when launched from the Home Screen. */
  standalone?: boolean;
}

/** True when the app runs installed (standalone), not as a browser tab. */
export function isStandaloneApp(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  const navigator = window.navigator as StandaloneNavigator;
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

/** Resolves whether the origin's site storage is already in persistent mode. */
export async function isStoragePersisted(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persisted) return false;
  try {
    return await navigator.storage.persisted();
  } catch {
    return false;
  }
}

/**
 * Requests persistent storage for the whole origin (localStorage, Cache API, IndexedDB).
 * Returns false when unsupported or declined; never throws. A user gesture raises the
 * chance of being granted in browsers with engagement heuristics.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  try {
    if (navigator.storage.persisted) {
      const already = await navigator.storage.persisted();
      if (already) return true;
    }
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
