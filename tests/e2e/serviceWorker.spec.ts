import { expect, test, type Page } from '@playwright/test';

/**
 * The offline service worker against the built app. The project's other browser tests block service workers, and from
 * 0.1.13 to 0.1.28 the worker was never registered without any test noticing: this file fails when it does not register.
 */
test.use({ serviceWorkers: 'allow' });

/** Waits until a worker controls the page, and returns how many registrations the origin has. */
async function registrations(page: Page): Promise<number> {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 15_000 });
  return page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
}

/** Every URL the worker keeps, as paths. */
async function cachedPaths(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const paths: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) paths.push(new URL(request.url).pathname);
    }
    return paths;
  });
}

for (const [locale, heading] of [
  ['en-US', 'Today at LMU'],
  ['de-DE', 'Heute an der LMU'],
] as const) {
  test(`registers on the first and on a second visit (${locale})`, async ({ browser }) => {
    const context = await browser.newContext({ locale });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    expect(await registrations(page)).toBe(1);
    await page.goto('/mensa');
    await page.goto('/');
    expect(await registrations(page)).toBe(1);
    await context.close();
  });
}

test('starts offline after one visit and keeps only app files', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'en-US' });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByText('Chickpea curry with basmati rice')).toBeVisible();
  await registrations(page);
  for (const [path, name] of [
    ['/mensa', 'Mensa'],
    ['/libraries', 'Libraries'],
    ['/timeline', 'Dates'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  }
  await page.goto('/privacy.html');
  await page.goto('/imprint.html');

  const kept = await cachedPaths(page);
  expect(kept).toContain('/');
  expect(kept.some((path) => /^\/assets\/messages-.+\.js$/.test(path))).toBe(true);
  // API answers stay with apiClient.ts (validated on every read), the legal pages always come from the server
  expect(kept.filter((path) => path.startsWith('/api/') || /privacy|imprint|legal\.css|licenses/i.test(path))).toEqual([]);

  await context.setOffline(true);
  await page.goto('/');
  await expect(page.getByText('Offline. Saved menus, rooms, and dates stay available on this device.')).toBeVisible();
  await expect(page.getByText('Chickpea curry with basmati rice')).toBeVisible();
  await page.goto('/mensa');
  await expect(page.getByText('Cheese spaetzle with crispy onions')).toBeVisible();
  await page.goto('/libraries');
  await expect(page.getByRole('heading', { name: 'Zentralbibliothek' })).toBeVisible();
  await expect(page.goto('/privacy.html')).rejects.toThrow(/ERR_INTERNET_DISCONNECTED/);
  await context.close();
});

test('Reload on the update notice loads the new version without the old worker', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'en-US' });
  const page = await context.newPage();
  await page.goto('/');
  await registrations(page);
  await page.route('/api/health', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: { ...body, version: '99.0.0' } });
  });
  await page.reload();
  const notice = page.getByRole('status').filter({ hasText: 'Update available' });
  await expect(notice).toBeVisible();
  await page.unroute('/api/health');
  await notice.getByRole('button', { name: 'Reload' }).click();
  await page.waitForURL(/[?&]_v=\d+/);
  await expect(page.getByRole('heading', { name: 'Today at LMU' })).toBeVisible();
  // The old worker and its cache are gone; the page that loaded registers a fresh one
  expect(await registrations(page)).toBe(1);
  await context.close();
});
