/**
 * Theme synchronization between stored user preferences and `<html data-theme data-black>` (S11, S33).
 * Storage keys intentionally match `src/sw/theme-init.source.js` so first paint has zero white flash.
 */

export type ThemeMode = 'system' | 'light' | 'dark';

export const THEME_STORAGE_KEY = 'wandelgang_theme';
export const PURE_BLACK_STORAGE_KEY = 'wandelgang_pure_black';

/** Applies `data-theme` and `data-black` attributes to `document.documentElement` and mirrors them for bootstrap. */
export function applyThemeAttributes(theme: ThemeMode, pureBlack: boolean): void {
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-app', 'lmu');
    if (theme === 'system') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', theme);
    }
    if (pureBlack) {
      root.setAttribute('data-black', '');
    } else {
      root.removeAttribute('data-black');
    }
  }

  try {
    if (theme === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, theme);

    if (pureBlack) localStorage.setItem(PURE_BLACK_STORAGE_KEY, '1');
    else localStorage.removeItem(PURE_BLACK_STORAGE_KEY);
  } catch {
    // Restricted storage environment; DOM attributes remain active for the current tab.
  }
}
