import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/**
 * Deleting one's own schedule entries and grades, and the reset's question (S2, S12, S26), in the built app: the first
 * tap only asks, the focus follows the question, and the question is removed once its exit motion has ended.
 */

test.describe('Deleting a schedule entry or a grade', () => {
  test('asks in the row before it deletes a schedule entry, by keyboard too @mobile', async ({ page }) => {
    await page.goto('/timeline');
    await page.getByRole('radio', { name: 'Schedule' }).click();
    await page.getByLabel('Title').fill('Linear Algebra II');
    await page.getByRole('button', { name: 'Add to schedule' }).click();

    const entry = page.getByRole('heading', { name: 'Linear Algebra II' });
    const trash = page.getByRole('button', { name: 'Remove Linear Algebra II' });
    const confirm = page.getByRole('button', { name: 'Delete Linear Algebra II' });
    await trash.focus();
    await page.keyboard.press('Enter');
    await expect(confirm).toBeFocused();
    await expect(entry).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(trash).toBeFocused();
    await expect(page.locator('.motion-row-out')).toHaveCount(0);

    await trash.click();
    await confirm.click();
    await expect(entry).toHaveCount(0);
    await page.reload();
    await page.getByRole('radio', { name: 'Schedule' }).click();
    await expect(page.getByRole('heading', { name: 'Add schedule item' })).toBeVisible();
    await expect(entry).toHaveCount(0);
  });

  test('asks in the row before it deletes a grade and keeps it on Cancel @mobile', async ({ page }) => {
    await page.goto('/timeline');
    await page.getByRole('radio', { name: 'Grades' }).click();
    await page.getByLabel('Module title').fill('Algorithms');
    await page.getByRole('button', { name: 'Add module' }).click();

    const entry = page.getByRole('listitem').filter({ hasText: 'Algorithms' });
    const trash = page.getByRole('button', { name: 'Remove Algorithms' });
    const confirm = page.getByRole('button', { name: 'Delete Algorithms' });
    await trash.click();
    await expect(confirm).toBeVisible();
    await expect(trash).toBeDisabled();
    // The question has its own line below the entry, so it covers nothing and a second tap on the trash button does not delete
    const [trashBox, confirmBox] = await Promise.all([trash.boundingBox(), confirm.boundingBox()]);
    expect(confirmBox !== null && trashBox !== null && confirmBox.y >= trashBox.y + trashBox.height).toBe(true);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(results.violations).toEqual([]);

    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('.motion-row-out')).toHaveCount(0);
    await expect(entry).toBeVisible();
    await expect(trash).toBeFocused();

    await trash.click();
    await confirm.click();
    await expect(entry).toHaveCount(0);
  });

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`brings the reset button back after Cancel with motion set to ${reducedMotion}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      await page.goto('/settings');
      await page.getByRole('tab', { name: 'Data and about' }).click();
      const reset = page.getByRole('button', { name: 'Reset', exact: true });
      await reset.click();
      await expect(page.getByText('This deletes your preferences, schedule and grades.')).toBeVisible();
      await page.getByRole('button', { name: 'Cancel' }).click();
      await expect(reset).toBeVisible();
      await expect(page.getByText('This deletes your preferences, schedule and grades.')).toHaveCount(0);
    });
  }
});
