import { expect, test } from '@playwright/test';

/**
 * Storage safety notice end-to-end (S2, S12, S16): the iOS seven-day eviction warning appears
 * only once personal study data exists in a browser tab, dismisses inline, and the dismissal
 * as well as the study data survive a reload through localStorage.
 */

test.describe('Storage safety notice on the personal study tools', () => {
  test('appears with personal data, dismisses, and stays dismissed after a reload', async ({ page }) => {
    await page.goto('/timeline');

    // The schedule tab without personal data shows the form, but no storage notice.
    await page.getByRole('radio', { name: 'Schedule' }).click();
    await expect(page.getByRole('heading', { name: 'Add schedule item' })).toBeVisible();
    await expect(page.getByRole('note')).toHaveCount(0);

    // Adding a schedule item makes the device-local data worth protecting.
    await page.getByLabel('Title').fill('Linear Algebra II');
    await page.getByLabel('Room or building').fill('M 118');
    await page.getByRole('button', { name: 'Add to schedule' }).click();
    await expect(page.getByRole('button', { name: 'Find M 118' })).toBeVisible();

    const notice = page.getByRole('note', { name: 'Keep your data on this device' });
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('Browsers can delete the data of websites you do not use for seven days.');
    await expect(notice).toContainText('In Safari: tap the share icon, then Add to Home Screen.');

    await page.getByRole('button', { name: 'Dismiss storage notice' }).click();
    await expect(page.getByRole('note')).toHaveCount(0);

    // The dismissal and the study data both survive a reload (device-local storage).
    await page.reload();
    await page.getByRole('radio', { name: 'Schedule' }).click();
    await expect(page.getByRole('button', { name: 'Find M 118' })).toBeVisible();
    await expect(page.getByRole('note')).toHaveCount(0);
  });

  test('shows the storage row in Settings with the install guidance for browser tabs', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();

    await page.getByRole('tab', { name: 'Data and about' }).click();
    await expect(page.getByText('Keeping data stored')).toBeVisible();
    await expect(page.getByText(/Browsers can also delete the data of websites/)).toBeVisible();
  });
});
