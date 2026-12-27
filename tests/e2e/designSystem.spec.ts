import { expect, test } from '@playwright/test';

/**
 * Browser-level checks for the AMSY invariants the static design audit cannot see (S9, S27, S33):
 * stored theme reaches the standalone privacy page, responsive type utilities really compile, native
 * controls use the app accent, shared pills stay pills, and the keyboard focus ring remains visible.
 */
test('keeps the AMSY design invariants in the built app', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('wandelgang_theme', 'dark');
    localStorage.setItem('wandelgang_pure_black', '1');
  });

  await page.goto('/privacy.html');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-black', '');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(0, 0, 0)');

  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await page.getByRole('tab', { name: 'Dining and study' }).click();
  // The app's own select (AMSY 5a): the field has the body size with a mouse, and no native one is left
  await expect(page.getByRole('combobox', { name: 'LMU faculty' })).toHaveCSS('font-size', '14px');
  await expect(page.locator('select')).toHaveCount(0);

  const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
  expect(accent).toBe('#52d687');

  await page.goto('/libraries');
  await expect(page.getByRole('heading', { name: 'Zentralbibliothek' })).toBeVisible();
  const radius = await page.evaluate(() => {
    const badge = Array.from(document.querySelectorAll('span')).find((el) => el.textContent === 'Eduroam');
    return badge ? getComputedStyle(badge).borderRadius : null;
  });
  expect(Number.parseFloat(radius ?? '0')).toBeGreaterThan(1000);

  await page.goto('/timeline');
  await expect(page.getByRole('heading', { name: 'Semester dates', level: 1 })).toBeVisible();
  await page.getByRole('radio', { name: 'Grades' }).click();
  const checkboxAccent = await page.evaluate(() => {
    const el = document.querySelector<HTMLInputElement>('input[type="checkbox"]');
    return el ? getComputedStyle(el).accentColor : null;
  });
  expect(checkboxAccent).toBe('rgb(82, 214, 135)');

  await page.keyboard.press('Tab');
  expect(
    await page.evaluate(() => {
      const el = document.activeElement;
      return el ? getComputedStyle(el).outlineWidth : null;
    })
  ).toBe('2px');
});
