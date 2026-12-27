import { beforeEach, describe, expect, it, vi } from 'vitest';
import { API_TIMEOUT_MS, clearLocalApiCache, fetchLibraries, fetchMensa } from '../../packages/web/src/lib/apiClient.ts';
import { activateLanguage, formatIsoDate, formatTimestamp, pickLocalized, setLanguageSetting } from '../../packages/web/src/i18n/index.ts';
import { navigateTo, parseLocation } from '../../packages/web/src/lib/router.ts';
import { PURE_BLACK_STORAGE_KEY, THEME_STORAGE_KEY } from '../../packages/web/src/lib/theme.ts';
import { DEFAULT_PREFERENCES, usePreferencesStore } from '../../packages/web/src/store/preferencesStore.ts';

describe('preferencesStore and theme bootstrap sync', () => {
  beforeEach(() => {
    usePreferencesStore.setState({ ...DEFAULT_PREFERENCES });
  });

  it('defaults to system theme with Pure black off (S33) and updates DOM attributes on change', () => {
    const state = usePreferencesStore.getState();
    expect(state.theme).toBe('system');
    expect(state.pureBlack).toBe(false);

    state.setTheme('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    state.setPureBlack(true);
    expect(document.documentElement.hasAttribute('data-black')).toBe(true);
    expect(localStorage.getItem(PURE_BLACK_STORAGE_KEY)).toBe('1');

    state.resetPreferences();
    expect(usePreferencesStore.getState().theme).toBe('system');
    expect(usePreferencesStore.getState().pureBlack).toBe(false);
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(document.documentElement.hasAttribute('data-black')).toBe(false);
  });

  it('toggles favorites, allergens, price group, diet filter, and faculty cleanly', () => {
    const store = usePreferencesStore.getState();
    store.toggleFavoriteCanteen('mensa-leopoldstr');
    store.toggleFavoriteBuilding('bt0030');
    store.toggleFavoriteLibrary('ub-zentral');
    store.toggleAllergen('gluten');
    store.setPriceGroup('guests');
    store.setDietFilter('vegan');
    store.setFacultyId('fak-16');

    expect(usePreferencesStore.getState()).toMatchObject({
      favoriteCanteenIds: ['mensa-leopoldstr'],
      favoriteBuildingIds: ['bt0030'],
      favoriteLibraryIds: ['ub-zentral'],
      excludedAllergens: ['gluten'],
      priceGroup: 'guests',
      dietFilter: 'vegan',
      facultyId: 'fak-16',
    });

    usePreferencesStore.getState().toggleFavoriteCanteen('mensa-leopoldstr');
    usePreferencesStore.getState().toggleAllergen('gluten');
    expect(usePreferencesStore.getState().favoriteCanteenIds).toHaveLength(0);
    expect(usePreferencesStore.getState().excludedAllergens).toHaveLength(0);
  });
});

describe('apiClient validation and offline cache fallback (S38, S39)', () => {
  it('caches valid API responses on device and falls back to cache when offline', async () => {
    const validPayload = {
      libraries: [
        {
          id: 'ub-zentral',
          name: 'Zentralbibliothek',
          category: 'central',
          address: 'Geschwister-Scholl-Platz 1',
          coordinates: { latitude: 48.15085, longitude: 11.58025 },
          rawHoursText: 'Montag – Freitag 8 – 22 Uhr',
          openingHours: [{ day: 'mon', start: '08:00', end: '22:00' }],
          websiteUrl: 'https://www.ub.lmu.de/',
          reservationUrl: null,
          note: null,
        },
      ],
      updatedAt: '2026-11-30T09:00:00Z',
    };

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(validPayload), { status: 200 }))
      .mockRejectedValueOnce(new Error('offline'));

    const onlineRes = await fetchLibraries();
    expect(onlineRes).toMatchObject({ ok: true, fromCache: false });
    expect(onlineRes.ok && onlineRes.data.libraries.length).toBe(1);

    const offlineRes = await fetchLibraries();
    expect(offlineRes).toMatchObject({ ok: true, fromCache: true });
    expect(offlineRes.ok && offlineRes.data.libraries[0]?.id).toBe('ub-zentral');

    clearLocalApiCache();
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const afterClear = await fetchLibraries();
    expect(afterClear.ok).toBe(false);
    fetchMock.mockRestore();
  });

  it('shows the stored copy when the server does not answer within the time limit', async () => {
    const payload = { libraries: [], updatedAt: '2026-11-30T09:00:00Z' };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }));
    await fetchLibraries();
    // A server that accepts the request and never answers: only the abort ends the wait
    fetchMock.mockImplementationOnce(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason ?? new DOMException('aborted', 'AbortError')));
        })
    );
    vi.useFakeTimers();
    try {
      const pending = fetchLibraries();
      await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 1);
      await expect(pending).resolves.toMatchObject({ ok: true, fromCache: true });
    } finally {
      vi.useRealTimers();
      fetchMock.mockRestore();
    }
  });

  it('still reports a cancelled request as cancelled, not as a stored copy', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        })
    );
    const controller = new AbortController();
    const pending = fetchLibraries(controller.signal);
    controller.abort();
    await expect(pending).resolves.toEqual({ ok: false, error: 'aborted' });
    fetchMock.mockRestore();
  });

  it('rejects malformed JSON payloads at the Zod boundary', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ invalid: true }), { status: 200 }));

    const badMensa = await fetchMensa();
    expect(badMensa.ok).toBe(false);
    fetchMock.mockRestore();
  });
});

describe('router and i18n helpers', () => {
  it('parses URL paths and query strings and updates browser history', () => {
    expect(parseLocation('/rooms?q=M%20118')).toEqual({ route: 'rooms', query: 'M 118' });
    expect(parseLocation('/mensa/')).toEqual({ route: 'mensa', query: '' });
    expect(parseLocation('/unknown-path')).toEqual({ route: 'home', query: '' });

    navigateTo('rooms', 'Audimax');
    expect(window.location.pathname).toBe('/rooms');
    expect(window.location.search).toBe('?q=Audimax');
    navigateTo('home');
  });

  it('switches between English and German and formats localized dates', async () => {
    await setLanguageSetting('de');
    expect(document.documentElement.lang).toBe('de');
    expect(pickLocalized({ en: 'Winter', de: 'Wintersemester' }, 'de')).toBe('Wintersemester');
    expect(formatIsoDate('2026-11-30', 'de')).toContain('Nov');
    expect(formatTimestamp('2026-11-30T10:30:00Z', 'en')).toContain('30');
    await activateLanguage('en');
    expect(document.documentElement.lang).toBe('en');
  });
});
