import { defineConfig } from '@lingui/cli';
import { formatter } from '@lingui/format-po';

/**
 * Translation catalogs (S17, S18): American English is the source language written through the Lingui `t` macro.
 * German (`de`) is the first translation; `pseudo` checks for untranslated literals and expanded label lengths.
 */
export default defineConfig({
  sourceLocale: 'en',
  locales: ['en', 'de', 'pseudo'],
  pseudoLocale: 'pseudo',
  format: formatter({ lineNumbers: false }),
  fallbackLocales: { default: 'en' },
  catalogs: [
    {
      path: '<rootDir>/packages/web/src/locales/{locale}/messages',
      include: ['<rootDir>/packages/web/src'],
      exclude: ['**/node_modules/**', '<rootDir>/packages/web/src/locales/**'],
    },
  ],
});
