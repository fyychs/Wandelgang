/**
 * The start of the app without a language file (offline before the worker kept them): it still mounts, in the
 * English source texts, instead of leaving a blank page.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

describe('activateStoredLanguage', () => {
  afterEach(() => {
    vi.doUnmock('../../packages/web/src/locales/en/messages.po');
    vi.doUnmock('../../packages/web/src/locales/de/messages.po');
    localStorage.clear();
    vi.resetModules();
  });

  it('resolves with the English source texts when no language file loads', async () => {
    vi.resetModules();
    const offline = () => {
      throw new TypeError('Failed to fetch dynamically imported module');
    };
    vi.doMock('../../packages/web/src/locales/en/messages.po', offline);
    vi.doMock('../../packages/web/src/locales/de/messages.po', offline);
    localStorage.setItem('wandelgang_language', 'de');
    const languages = await import('../../packages/web/src/i18n/index.ts');
    const { i18n } = await import('@lingui/core');

    await expect(languages.activateStoredLanguage()).resolves.toBeUndefined();

    expect(i18n.locale).toBe('en');
    expect(i18n._('Today at LMU')).toBe('Today at LMU');
    expect(document.documentElement.lang).toBe('en');
  });
});
