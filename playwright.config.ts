import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end and WCAG 2.1 AA accessibility checks (tests/e2e/): launches the built production bundle against
 * an isolated in-memory SQLite database with background network fetching disabled so runs are fast and deterministic.
 */
const port = process.env.E2E_PORT ?? '4327';
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: process.env.CI ? 2 : 3,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    locale: 'en-US',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, grep: /@mobile/ },
  ],
  webServer: {
    command: 'node scripts/e2e-server.mjs',
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    timeout: 30_000,
    env: {
      PORT: port,
      HOST: '127.0.0.1',
      NODE_ENV: 'production',
      DATABASE_PATH: ':memory:',
      FETCH_ON_STARTUP: 'false',
      REFRESH_INTERVAL_MINUTES: '360',
      IMPRINT_NAME: 'Test Operator',
      IMPRINT_CARE_OF: 'c/o Test Address Service',
      IMPRINT_STREET: 'Teststraße 1',
      IMPRINT_CITY: '80539 München',
      IMPRINT_EMAIL: 'imprint@example.org',
    },
  },
});
