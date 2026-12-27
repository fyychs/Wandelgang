/**
 * StorageManager persistence helpers (S16, S39): graceful degradation on unsupported or
 * throwing user agents, the persisted() short-circuit, and standalone (installed) detection.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isStandaloneApp, isStoragePersisted, requestPersistentStorage } from '../../packages/web/src/lib/storagePersistence.ts';

function mockMatchMedia(matches: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches }) as MediaQueryList)
  );
}

function mockStorageApi(value: { persisted?: () => Promise<boolean>; persist?: () => Promise<boolean> } | undefined): void {
  Object.defineProperty(window.navigator, 'storage', { value, configurable: true });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  mockStorageApi(undefined);
});

describe('isStandaloneApp', () => {
  it('is true when the display mode is standalone', () => {
    mockMatchMedia(true);
    expect(isStandaloneApp()).toBe(true);
  });

  it('is true for the legacy iOS navigator.standalone flag', () => {
    mockMatchMedia(false);
    Object.defineProperty(window.navigator, 'standalone', { value: true, configurable: true });
    expect(isStandaloneApp()).toBe(true);
    Object.defineProperty(window.navigator, 'standalone', { value: false, configurable: true });
  });

  it('is false in a browser tab', () => {
    mockMatchMedia(false);
    expect(isStandaloneApp()).toBe(false);
  });
});

describe('isStoragePersisted', () => {
  it('resolves the persisted state from the StorageManager API', async () => {
    mockStorageApi({ persisted: () => Promise.resolve(true) });
    await expect(isStoragePersisted()).resolves.toBe(true);
  });

  it('resolves false when the API is missing or throws', async () => {
    mockStorageApi(undefined);
    await expect(isStoragePersisted()).resolves.toBe(false);

    mockStorageApi({
      persisted: () => {
        throw new Error('not implemented');
      },
    });
    await expect(isStoragePersisted()).resolves.toBe(false);
  });
});

describe('requestPersistentStorage', () => {
  it('returns true when the user agent grants persistent storage', async () => {
    const persist = vi.fn(() => Promise.resolve(true));
    mockStorageApi({ persisted: () => Promise.resolve(false), persist });
    await expect(requestPersistentStorage()).resolves.toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('skips the request when storage is already persistent', async () => {
    const persist = vi.fn(() => Promise.resolve(true));
    mockStorageApi({ persisted: () => Promise.resolve(true), persist });
    await expect(requestPersistentStorage()).resolves.toBe(true);
    expect(persist).not.toHaveBeenCalled();
  });

  it('resolves false when declined, unsupported, or throwing', async () => {
    mockStorageApi({ persisted: () => Promise.resolve(false), persist: () => Promise.resolve(false) });
    await expect(requestPersistentStorage()).resolves.toBe(false);

    mockStorageApi(undefined);
    await expect(requestPersistentStorage()).resolves.toBe(false);

    mockStorageApi({
      persisted: () => Promise.resolve(false),
      persist: () => {
        throw new Error('denied');
      },
    });
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });
});
