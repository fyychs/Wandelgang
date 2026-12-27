/**
 * Single device-local client preference store (Zustand + localStorage, S38).
 * Holds appearance (Light / Dark / Pure black, S33), dining filters, favorites, and faculty selection.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AllergenCode, DietFilter, PriceGroup } from '@wandelgang/shared';
import { applyThemeAttributes, PURE_BLACK_STORAGE_KEY, THEME_STORAGE_KEY, type ThemeMode } from '../lib/theme.ts';
import { followOtherTabs } from './followOtherTabs.ts';

function readBootstrapTheme(): ThemeMode {
  try {
    const val = localStorage.getItem(THEME_STORAGE_KEY);
    if (val === 'light' || val === 'dark') return val;
  } catch {
    // Storage unavailable; default to system theme.
  }
  return 'system';
}

function readBootstrapPureBlack(): boolean {
  try {
    return localStorage.getItem(PURE_BLACK_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export interface PreferencesData {
  theme: ThemeMode;
  pureBlack: boolean;
  priceGroup: PriceGroup;
  dietFilter: DietFilter;
  excludedAllergens: AllergenCode[];
  favoriteCanteenIds: string[];
  favoriteBuildingIds: string[];
  favoriteLibraryIds: string[];
  facultyId: string | null;
}

export interface PreferencesStore extends PreferencesData {
  setTheme: (theme: ThemeMode) => void;
  setPureBlack: (enabled: boolean) => void;
  setPriceGroup: (group: PriceGroup) => void;
  setDietFilter: (diet: DietFilter) => void;
  toggleAllergen: (allergen: AllergenCode) => void;
  toggleFavoriteCanteen: (canteenId: string) => void;
  toggleFavoriteBuilding: (buildingId: string) => void;
  toggleFavoriteLibrary: (libraryId: string) => void;
  setFacultyId: (facultyId: string | null) => void;
  resetPreferences: () => void;
}

export const DEFAULT_PREFERENCES: PreferencesData = {
  theme: 'system',
  pureBlack: false,
  priceGroup: 'students',
  dietFilter: 'all',
  excludedAllergens: [],
  favoriteCanteenIds: [],
  favoriteBuildingIds: [],
  favoriteLibraryIds: [],
  facultyId: null,
};

function toggleString(list: readonly string[], item: string): string[] {
  return list.includes(item) ? list.filter((entry) => entry !== item) : [...list, item];
}

export const usePreferencesStore = create<PreferencesStore>()(
  persist(
    (set, get) => ({
      ...DEFAULT_PREFERENCES,
      theme: readBootstrapTheme(),
      pureBlack: readBootstrapPureBlack(),
      setTheme(theme) {
        applyThemeAttributes(theme, get().pureBlack);
        set({ theme });
      },
      setPureBlack(pureBlack) {
        applyThemeAttributes(get().theme, pureBlack);
        set({ pureBlack });
      },
      setPriceGroup(priceGroup) {
        set({ priceGroup });
      },
      setDietFilter(dietFilter) {
        set({ dietFilter });
      },
      toggleAllergen(allergen) {
        set((state) => ({
          excludedAllergens: state.excludedAllergens.includes(allergen)
            ? state.excludedAllergens.filter((a) => a !== allergen)
            : [...state.excludedAllergens, allergen],
        }));
      },
      toggleFavoriteCanteen(canteenId) {
        set((state) => ({ favoriteCanteenIds: toggleString(state.favoriteCanteenIds, canteenId) }));
      },
      toggleFavoriteBuilding(buildingId) {
        set((state) => ({ favoriteBuildingIds: toggleString(state.favoriteBuildingIds, buildingId) }));
      },
      toggleFavoriteLibrary(libraryId) {
        set((state) => ({ favoriteLibraryIds: toggleString(state.favoriteLibraryIds, libraryId) }));
      },
      setFacultyId(facultyId) {
        set({ facultyId });
      },
      resetPreferences() {
        applyThemeAttributes(DEFAULT_PREFERENCES.theme, DEFAULT_PREFERENCES.pureBlack);
        set({ ...DEFAULT_PREFERENCES });
      },
    }),
    {
      name: 'wandelgang_prefs_v1',
      onRehydrateStorage() {
        return (state) => {
          if (state) {
            applyThemeAttributes(state.theme, state.pureBlack);
          }
        };
      },
    }
  )
);

followOtherTabs(usePreferencesStore);
