import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vitest/config';
import { lingui } from '@lingui/vite-plugin';

const sharedEntry = path.resolve(import.meta.dirname, 'packages/shared/src/index.ts');
const appVersion = fs.readFileSync(path.resolve(import.meta.dirname, 'VERSION'), 'utf8').trim();

/**
 * Vitest workspace projects: `shared`, `server`, and `quality` run in fast Node environments without jsdom;
 * `web` runs in jsdom with Lingui macro transform enabled. Coverage thresholds only rise (S2).
 */
export default defineConfig({
  resolve: {
    alias: {
      '@wandelgang/shared': sharedEntry,
    },
  },
  test: {
    projects: [
      {
        resolve: { alias: { '@wandelgang/shared': sharedEntry } },
        test: {
          name: 'shared',
          include: ['tests/shared/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        resolve: { alias: { '@wandelgang/shared': sharedEntry } },
        test: {
          name: 'server',
          include: ['tests/server/**/*.test.ts'],
          environment: 'node',
          isolate: true,
          // A refresh reads each page on a thread of its own, which starts from the TypeScript sources in about 0.1 s: a
          // run over the whole catalog takes about 4 s on a loaded machine, too close to the default of 5 s
          testTimeout: 30_000,
          env: {
            NODE_ENV: 'test',
            DATABASE_PATH: ':memory:',
            FETCH_ON_STARTUP: 'false',
            REFRESH_INTERVAL_MINUTES: '0',
          },
        },
      },
      {
        resolve: { alias: { '@wandelgang/shared': sharedEntry } },
        test: {
          name: 'quality',
          include: ['tests/quality/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        plugins: [lingui({ macroTransform: true })],
        define: {
          __APP_VERSION__: JSON.stringify(appVersion),
        },
        resolve: { alias: { '@wandelgang/shared': sharedEntry } },
        test: {
          name: 'web',
          include: ['tests/web/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          setupFiles: ['tests/setup/vitest.setup.ts'],
          globals: true,
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'json-summary', 'lcov'],
      include: ['packages/shared/src/**/*.ts', 'packages/server/src/**/*.ts', 'packages/web/src/**/*.{ts,tsx}'],
      exclude: [
        'packages/web/src/locales/**',
        'packages/web/src/main.tsx',
        'packages/web/src/sw/**',
        'packages/server/src/index.ts',
        'packages/server/src/data/**',
        '**/*.d.ts',
      ],
      thresholds: {
        lines: 80,
        branches: 70,
        functions: 80,
        statements: 80,
      },
    },
  },
});
