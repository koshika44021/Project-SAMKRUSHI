import { expect, test } from '@playwright/test';
import {
  devZone,
  removeSlots,
  resetSettingsZone,
  restoreSetting,
  settingsZone,
  settingValue,
} from './checkout-fixture';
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

test.describe('operations: delivery slots', () => {
  test.use({ storageState: storageStateFor('ops') });

  test('adds a slot, checks the window, then changes capacity and closes it', async ({ page }) => {
    const zone = await devZone();
    // A far-future date of its own, so checkout tests never see this slot.
    const day = new Date(Date.now() + (400 + Math.floor(Math.random() * 400)) * 86_400_000);
    const date = day.toISOString().slice(0, 10);
    try {
      await page.goto('/overview');
      await page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link', { name: 'Settings', exact: true })
        .click();
      await expect(page).toHaveURL(/\/settings\/zones$/);
      const sections = page.getByRole('navigation', { name: 'Settings' });
      await expect(sections.getByRole('link')).toHaveText([
        'Service zones & PINs',
        'Delivery slots',
        /^Packs\s*New$/,
        /^Nutrition targets\s*New$/,
        'Pause deliveries',
      ]);

      await page.goto(`/settings/slots?zone=${zone.id}&date=${date}`);
      const card = page.getByTestId('delivery-slots');
      await expect(card).toContainText(zone.name);
      await card.getByRole('button', { name: 'Add slot' }).click();
      const drawer = page.getByRole('dialog');
      await drawer.getByLabel('Window starts').fill('06:15');
      await drawer.getByLabel('Window ends').fill('06:00');
      await drawer.getByLabel('Order cutoff time').fill('22:00');
      await drawer.getByLabel('Capacity (orders)').fill('25');
      await drawer.getByLabel('Reason for the change').fill('E2E slot');
      await drawer.getByRole('button', { name: 'Add slot' }).click();
      await expect(drawer.getByText('The window must end after it starts')).toBeVisible();
      await drawer.getByLabel('Window ends').fill('08:15');
      await drawer.getByRole('button', { name: 'Add slot' }).click();
      await expect(drawer).toBeHidden();

      const row = card.getByTestId('delivery-slot').filter({ hasText: '6:15' });
      await expect(row).toContainText('10:00 pm, day before');
      await expect(row).toContainText('0/25');
      await expect(row).toContainText('Open');

      await row.getByRole('button', { name: /^Edit slot/ }).click();
      await drawer.getByLabel('Capacity (orders)').fill('30');
      await drawer.getByLabel('Status').selectOption('closed');
      await drawer.getByLabel('Reason for the change').fill('E2E close');
      await drawer.getByRole('button', { name: 'Save slot' }).click();
      await expect(drawer).toBeHidden();
      await expect(row).toContainText('0/30');
      await expect(row).toContainText('Closed');
    } finally {
      await removeSlots(zone.id, date);
    }
  });
});

test.describe('operations: zones and pausing', () => {
  test.use({ storageState: storageStateFor('ops') });

  test('renames a zone, adds and removes a PIN, pauses and resumes the zone', async ({ page }) => {
    const zone = await settingsZone();
    const pin = `99959${Math.floor(Math.random() * 10)}`;
    try {
      await page.goto('/settings/zones');
      const card = page.getByTestId(`zone-${zone.code}`);
      await card.getByRole('button', { name: 'Rename' }).click();
      const drawer = page.getByRole('dialog');
      await drawer.getByLabel('Zone name').fill(`${zone.name} ${runId}`);
      await drawer.getByLabel('Reason for the change').fill('E2E rename');
      await drawer.getByRole('button', { name: 'Save name' }).click();
      await expect(drawer).toBeHidden();
      await expect(card.getByRole('heading', { name: `${zone.name} ${runId}` })).toBeVisible();

      const add = page.getByTestId(`add-pin-${zone.code}`);
      await add.getByLabel('New PIN code').fill(pin);
      await add.getByLabel('Reason').fill('E2E pin');
      await add.getByRole('button', { name: 'Add PIN' }).click();
      await expect(page.getByTestId(`pins-${zone.code}`)).toContainText(pin);
      await add.getByLabel('New PIN code').fill(pin);
      await add.getByLabel('Reason').fill('E2E pin again');
      await add.getByRole('button', { name: 'Add PIN' }).click();
      await expect(add.getByText('This PIN is already in this zone')).toBeVisible();

      await card.getByRole('button', { name: `Remove PIN ${pin}` }).click();
      await drawer.getByLabel('Reason for the change').fill('E2E pin out');
      await drawer.getByRole('button', { name: 'Remove PIN' }).click();
      await expect(drawer).toBeHidden();
      await expect(card.getByRole('button', { name: `Remove PIN ${pin}` })).toHaveCount(0);

      await page.goto('/settings/pause');
      const row = page.getByTestId(`pause-zone-${zone.code}`);
      await row.getByRole('button', { name: 'Pause' }).click();
      await drawer.getByLabel('Reason for the change').fill('E2E pause');
      await drawer.getByRole('button', { name: 'Pause deliveries' }).click();
      await expect(drawer.getByText(/Write the message customers see/)).toBeVisible();
      await drawer.getByLabel('Message for customers').fill('E2E: no deliveries today');
      await drawer.getByRole('button', { name: 'Pause deliveries' }).click();
      await expect(drawer).toBeHidden();
      await expect(row).toContainText('Paused');
      await expect(row).toContainText('E2E: no deliveries today');

      await row.getByRole('button', { name: 'Resume' }).click();
      await drawer.getByLabel('Reason for the change').fill('E2E resume');
      await drawer.getByRole('button', { name: 'Resume deliveries' }).click();
      await expect(drawer).toBeHidden();
      await expect(row).toContainText('Taking orders');
    } finally {
      await resetSettingsZone(zone.id);
    }
  });
});

test.describe('finance: delivery slots', () => {
  test.use({ storageState: storageStateFor('finance') });

  test('cannot open Delivery slots', async ({ page }) => {
    await page.goto('/settings/slots');
    await expect(page).toHaveURL(/forbidden/);
  });
});
