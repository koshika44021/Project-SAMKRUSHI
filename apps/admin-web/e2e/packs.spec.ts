import { expect, test } from '@playwright/test';
import {
  nutritionTargetState,
  packTypeState,
  restoreNutritionTarget,
  restorePackType,
  restoreSetting,
  settingValue,
} from './checkout-fixture';
import { storageStateFor } from './fixtures';

// M2-5 step 5.5 (ADR-0021 §2, §7, §8; designs m2-admin 28 and 29): Settings › Packs and
// Nutrition targets. Operations change them with a reason; finance and the viewer are refused.
// The tests put back what they change. Serial: both tests change pack settings.
test.describe.configure({ mode: 'serial' });

test.describe('operations: Settings › Packs', () => {
  test.use({ storageState: storageStateFor('ops') });

  test('changes a pack type, the reminder and the suggestions with a reason', async ({ page }) => {
    const week = await packTypeState('one_week');
    const reminder = await settingValue('packs.reminder');
    const suggestions = await settingValue('packs.suggestions');
    try {
      await page.goto('/settings/packs');
      const sections = page.getByRole('navigation', { name: 'Settings' });
      await expect(sections.getByRole('link', { name: /^Packs/ })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(page.getByTestId('pack-types').getByRole('row')).toHaveCount(4);
      await expect(
        page.getByTestId('pack-type-three_day').getByRole('radio', { name: /is the default/ }),
      ).toHaveAttribute('aria-checked', 'true');
      const row = page.getByTestId('pack-type-one_week');
      await expect(row).toContainText('1-week pack');
      await expect(row).toContainText('Sum of items');

      // The switch opens the drawer with the change made; saving needs a reason.
      const shown = String(!week.is_visible);
      await row.getByRole('switch', { name: 'Show the 1-week pack in the app' }).click();
      const drawer = page.getByRole('dialog');
      await expect(drawer.getByTestId('pack-type-visible')).toHaveAttribute('aria-checked', shown);
      await drawer.getByRole('button', { name: 'Save pack type' }).click();
      await expect(drawer.getByText('Give a reason (at least 3 characters)')).toBeVisible();
      await drawer.getByLabel('Reason for the change').fill('E2E week pack switch');
      await drawer.getByRole('button', { name: 'Save pack type' }).click();
      await expect(drawer).toBeHidden();
      await expect(
        page.getByTestId('pack-type-one_week').getByRole('switch', { name: /Show the 1-week/ }),
      ).toHaveAttribute('aria-checked', shown);

      await page.getByTestId('edit-reminder-time').click();
      await drawer.getByLabel('Send at').fill('09:15');
      await drawer.getByLabel('Reason for the change').fill('E2E later reminder');
      await drawer.getByRole('button', { name: 'Save reminder' }).click();
      await expect(drawer).toBeHidden();
      await expect(page.getByTestId('reminder-time')).toHaveText('9:15 AM');
      await expect(page.getByTestId('reminder-title')).toContainText('3-day pack');

      const meter = String(!(suggestions as { meterEnabled: boolean }).meterEnabled);
      await page.getByTestId('switch-meter').click();
      await expect(drawer.getByTestId('suggestions-meter')).toHaveAttribute('aria-checked', meter);
      await drawer.getByLabel('Reason for the change').fill('E2E meter switch');
      await drawer.getByRole('button', { name: 'Save suggestions' }).click();
      await expect(drawer).toBeHidden();
      await expect(page.getByTestId('switch-meter')).toHaveAttribute('aria-checked', meter);
    } finally {
      await restorePackType('one_week', week);
      await restoreSetting('packs.reminder', reminder);
      await restoreSetting('packs.suggestions', suggestions);
    }
  });

  test('changes a daily amount with a reason; it then needs founder approval', async ({ page }) => {
    const child = await nutritionTargetState('child');
    try {
      await page.goto('/settings/nutrition');
      const row = page.getByTestId('target-child');
      await expect(row).toContainText('Child');
      await row.getByRole('button', { name: 'Edit the daily amounts for Child' }).click();
      const drawer = page.getByRole('dialog');
      await drawer.getByLabel('Vegetables (g)').fill(String(child.vegetables_g + 10));
      await drawer.getByLabel('Reason for the change').fill('E2E child amount');
      await drawer.getByRole('button', { name: 'Save amounts' }).click();
      await expect(drawer).toBeHidden();
      await expect(page.getByTestId('target-child')).toContainText(`${child.vegetables_g + 10} g`);
      await expect(page.getByTestId('target-child')).toContainText('Needs founder approval');
    } finally {
      await restoreNutritionTarget('child', child);
    }
  });
});

for (const role of ['finance', 'viewer'] as const) {
  test.describe(`${role}: pack settings`, () => {
    test.use({ storageState: storageStateFor(role) });

    test('cannot open Packs or Nutrition targets', async ({ page }) => {
      await page.goto('/settings/packs');
      await expect(page).toHaveURL(/forbidden/);
      await page.goto('/settings/nutrition');
      await expect(page).toHaveURL(/forbidden/);
    });
  });
}
