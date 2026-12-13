import { expect, test } from '@playwright/test';
import { storageStateFor } from './fixtures';

// M2-2 step 2.3 (ADR-0018 §4): global search in the header (Ctrl K), role-aware groups.
// Uses the DEV seed catalog ("Apple (DEV)").

test.describe('super admin: global search', () => {
  test.use({ storageState: storageStateFor('super') });

  test('opens with Ctrl K, needs 2 characters and opens a product result', async ({ page }) => {
    await page.goto('/overview');
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog', { name: 'Search' });
    await expect(dialog).toBeVisible();
    const input = dialog.getByRole('textbox', { name: 'Search' });
    await input.fill('A');
    await expect(dialog.getByTestId('global-search-results')).toContainText(
      'Type at least 2 characters.',
    );
    await input.fill('Apple');
    await expect(dialog.getByRole('tab', { name: /^Orders/ })).toBeVisible();
    const result = dialog.getByRole('link', { name: /Apple \(DEV\)/ });
    await expect(result).toBeVisible();
    await result.click();
    await expect(page).toHaveURL(/\/availability\?product=/);
    await expect(dialog).toBeHidden();
  });
});

test.describe('viewer: global search', () => {
  test.use({ storageState: storageStateFor('viewer') });

  test('sees products but no orders or customers', async ({ page }) => {
    await page.goto('/farmers');
    await page.getByTestId('global-search-open').click();
    const dialog = page.getByRole('dialog', { name: 'Search' });
    await dialog.getByRole('textbox', { name: 'Search' }).fill('Apple');
    await expect(dialog.getByRole('link', { name: /Apple \(DEV\)/ })).toBeVisible();
    await expect(dialog.getByRole('tab', { name: /^Products/ })).toBeVisible();
    await expect(dialog.getByRole('tab', { name: /^Orders/ })).toHaveCount(0);
    await expect(dialog.getByRole('tab', { name: /^Customers/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
});
