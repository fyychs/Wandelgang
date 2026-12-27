/**
 * Interface internationalization powered by Lingui 6 (S17, S18).
 * American English is the source language written through the `t` macro; German (`de`) is the first translation;
 * `pseudo` exposes untranslated literals and expanded strings during audits.
 */
import { Children, cloneElement, isValidElement, useSyncExternalStore, type ReactNode } from 'react';
import { i18n, type Messages } from '@lingui/core';

/** Offered interface languages, each labeled in its own language. */
export const LANGUAGES = [
  { value: 'en', name: 'English' },
  { value: 'de', name: 'Deutsch' },
] as const;

export type Language = (typeof LANGUAGES)[number]['value'];
export type LanguageSetting = 'system' | Language;
export type CatalogLanguage = Language | 'pseudo';

const STORAGE_KEY = 'wandelgang_language';

const catalogs: Record<CatalogLanguage, () => Promise<{ messages: Messages }>> = {
  en: () => import('../locales/en/messages.po'),
  de: () => import('../locales/de/messages.po'),
  pseudo: () => import('../locales/pseudo/messages.po'),
};

function isLanguage(value: unknown): value is Language {
  return LANGUAGES.some((item) => item.value === value);
}

/** Reads the language setting stored on this device. */
export function readLanguageSetting(): LanguageSetting | 'pseudo' {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === 'pseudo' || isLanguage(value)) return value;
  } catch {
    // Storage unavailable in restricted browser mode; default to system language.
  }
  return 'system';
}

/** Returns the first supported browser language (`de-AT` resolves to `de`), or English. */
export function systemLanguage(): Language {
  const wanted = typeof navigator !== 'undefined' ? (navigator.languages.length > 0 ? navigator.languages : [navigator.language]) : [];
  for (const tag of wanted) {
    const base = String(tag || '')
      .toLowerCase()
      .split('-')[0];
    if (isLanguage(base)) return base;
  }
  return 'en';
}

function resolveCatalog(setting: LanguageSetting | 'pseudo'): CatalogLanguage {
  return setting === 'system' ? systemLanguage() : setting;
}

/** Loads a compiled PO catalog and activates it globally in Lingui and `<html lang>`. */
export async function activateLanguage(language: CatalogLanguage): Promise<void> {
  const { messages } = await catalogs[language]();
  i18n.loadAndActivate({ locale: language, locales: language === 'pseudo' ? ['en'] : [language], messages });
  if (typeof document !== 'undefined') {
    document.documentElement.lang = language === 'pseudo' ? 'en' : language;
  }
}

let currentSetting: LanguageSetting | 'pseudo' = typeof window !== 'undefined' ? readLanguageSetting() : 'system';
const listeners = new Set<() => void>();

/**
 * Loads the stored (or system) language at app startup, falling back to English on failure. When no language file can be
 * loaded at all (offline, before the worker kept them), it starts with the English source texts instead of not at all.
 */
export async function activateStoredLanguage(): Promise<void> {
  currentSetting = readLanguageSetting();
  try {
    await activateLanguage(resolveCatalog(currentSetting));
  } catch {
    try {
      await activateLanguage('en');
    } catch {
      i18n.loadAndActivate({ locale: 'en', messages: {} });
      if (typeof document !== 'undefined') document.documentElement.lang = 'en';
    }
  }
  listeners.forEach((listener) => listener());
}

/** Changes the active interface language and remembers the preference on this device. */
export async function setLanguageSetting(next: LanguageSetting): Promise<void> {
  try {
    if (next === 'system') localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Preference still applies for the current session when storage is blocked.
  }
  await activateLanguage(resolveCatalog(next));
  currentSetting = next;
  listeners.forEach((listener) => listener());
}

/** Subscribes to the stored language choice (`system` | `en` | `de`). */
export function useLanguageSetting(): LanguageSetting | 'pseudo' {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => currentSetting,
    () => 'system'
  );
}

/** Subscribes to the resolved active Lingui locale (`en` | `de` | `pseudo`). */
export function useActiveLanguage(): string {
  return useSyncExternalStore(
    (onChange) => i18n.on('change', onChange),
    () => i18n.locale || 'en',
    () => 'en'
  );
}

/** Picks the localized variant from a shared `{ en, de }` record for the active locale. */
export function pickLocalized(text: { en: string; de: string }, locale: string): string {
  return locale.startsWith('de') ? text.de : text.en;
}

/** Formats an ISO date (`YYYY-MM-DD`) in the active locale via `Intl.DateTimeFormat` (S18). */
export function formatIsoDate(isoDate: string, locale: string, options?: Intl.DateTimeFormatOptions): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat(locale === 'pseudo' ? 'en' : locale, {
    timeZone: 'Europe/Berlin',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...options,
  }).format(date);
}

/** Formats an ISO timestamp for update-status footers using `Intl.DateTimeFormat` (S18). */
export function formatTimestamp(isoTimestamp: string, locale: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return isoTimestamp;
  return new Intl.DateTimeFormat(locale === 'pseudo' ? 'en' : locale, {
    timeZone: 'Europe/Berlin',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

/** Re-renders its subtree when the active language changes without unmounting state. */
export function LanguageRoot({ children }: { children: ReactNode }) {
  useActiveLanguage();
  return Children.map(children, (child) => (isValidElement(child) ? cloneElement(child) : child));
}
