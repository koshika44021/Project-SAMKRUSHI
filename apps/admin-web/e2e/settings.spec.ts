import { expect, test } from '@playwright/test';
import { restoreSetting, settingValue } from './checkout-fixture';
import { runId, storageStateFor } from './fixtures';

// M2-2 step 2.7 (ADR-0018 §8): the Settings sections and Store & contacts. The test puts the
// settings it changes back afterwards.

test.describe('super admin: store & contacts', () => {
  test.use({ storageState: storageStateFor('super') });

  test('edits the store name and the support contacts with a reason', async ({ page }) => {
    const name = await settingValue('store.display_name');
    const contacts = await settingValue('support.contacts');
    try {
      await page.goto('/overview');
      await page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link', { name: 'Settings' })
        .click();
      await expect(page).toHaveURL(/\/settings\/store$/);
      const sections = page.getByRole('navigation', { name: 'Settings' });
      await expect(sections.getByRole('link', { name: 'Store & contacts' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(sections.getByRole('link', { name: 'Fees & limits' })).toBeVisible();

      const store = page.getByTestId('store-name-form');
      await store.getByLabel('Store name').fill(`SAMKRUSHI E2E ${runId}`);
      await store.getByRole('button', { name: 'Save name' }).click();
      await expect(store.getByRole('alert')).toContainText('Give a reason');
      await store.getByLabel('Reason for the change').fill('E2E rename');
      await store.getByRole('button', { name: 'Save name' }).click();
      await expect(store.getByText('Store name saved.')).toBeVisible();
      await expect(page.getByTestId('store-card')).toContainText('changed');

      const support = page.getByTestId('support-contacts-form');
      await support.getByLabel('Support phone').fill('99999 99992');
      await support.getByLabel('Support email').fill('help@e2e.samkrushi.invalid');
      await support.getByLabel('Support hours').fill('Every day, 7 AM to 7 PM');
      await support.getByLabel('Reason for the change').fill('E2E contacts');
      await support.getByRole('button', { name: 'Save contacts' }).click();
      await expect(support.getByText('Support contacts saved.')).toBeVisible();
      await expect(support.getByLabel('Support phone')).toHaveValue('99999 99992');
      await page.reload();
      await expect(
        page.getByTestId('support-contacts-form').getByLabel('Support phone'),
      ).toHaveValue('+919999999992');
    } finally {
      await restoreSetting('store.display_name', name);
      await restoreSetting('support.contacts', contacts);
    }
  });
});

test.describe('operations: store & contacts', () => {
  test.use({ storageState: storageStateFor('ops') });

  test('cannot open Store & contacts', async ({ page }) => {
    await page.goto('/settings/store');
    await expect(page).toHaveURL(/forbidden/);
  });
});
