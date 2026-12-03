import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function assertNoA11yViolations(page: Page, contextLabel: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(results.violations, `Accessibility violations on ${contextLabel}`).toEqual([]);
}

const ROUTES = ['/', '/mensa', '/rooms', '/libraries', '/timeline', '/campus', '/settings'] as const;

test.describe('WCAG 2.1 AA accessibility audit across all themes (S33, S34)', () => {
  test('passes axe WCAG 2.1 AA in Light theme on every screen', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/settings');
    await page.getByRole('radio', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    for (const route of ROUTES) {
      await page.goto(route);
      await expect(page.locator('main h1')).toBeVisible();
      await assertNoA11yViolations(page, `Light ${route}`);
    }
  });

  test('passes axe WCAG 2.1 AA in Dark theme on every screen', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/settings');
    await page.getByRole('radio', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    for (const route of ROUTES) {
      await page.goto(route);
      await expect(page.locator('main h1')).toBeVisible();
      await assertNoA11yViolations(page, `Dark ${route}`);
    }
  });

  test('passes axe WCAG 2.1 AA in Pure black theme on every screen', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/settings');
    await page.getByRole('radio', { name: 'Dark' }).click();
    await page.getByRole('switch', { name: 'Pure black' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-black', '');

    for (const route of ROUTES) {
      await page.goto(route);
      await expect(page.locator('main h1')).toBeVisible();
      await assertNoA11yViolations(page, `Pure black ${route}`);
    }
  });
});

test.describe('WCAG 2.1 AA on the standalone legal pages', () => {
  const THEMES = [
    { label: 'Light', theme: 'light', black: '0' },
    { label: 'Dark', theme: 'dark', black: '0' },
    { label: 'Pure black', theme: 'dark', black: '1' },
  ] as const;

  for (const { label, theme, black } of THEMES) {
    test(`passes axe on the imprint and privacy pages in ${label}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.addInitScript(
        ([storedTheme, storedBlack]) => {
          localStorage.setItem('wandelgang_theme', storedTheme);
          localStorage.setItem('wandelgang_pure_black', storedBlack);
        },
        [theme, black] as const
      );
      for (const route of ['/imprint.html', '/privacy.html']) {
        await page.goto(route);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await assertNoA11yViolations(page, `${label} ${route}`);
      }
    });
  }
});
