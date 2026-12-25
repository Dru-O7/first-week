import { expect, test } from '@playwright/test';

test('the page opens on the title screen', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Detached HEAD' })).toBeVisible();
});
