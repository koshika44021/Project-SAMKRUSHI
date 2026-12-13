import { expect, test } from '@playwright/test';
import { storageStateFor, USERS } from './fixtures';

// M2-2 step 2.6 (ADR-0018 §7): the Overview greeting, date chips, the supply chart (8 or 30
// days) and the Recent updates feed, by role.

test.describe('operations: overview', () => {
  test.use({ storageState: storageStateFor('ops') });

  test('greets by first name, switches the date and the chart range', async ({ page }) => {
    await page.goto('/overview');
    const first = USERS.ops.name.split(' ')[0] ?? '';
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      new RegExp(`^Good (morning|afternoon|evening), ${first}$`),
    );
    const dates = page.getByRole('navigation', { name: 'Business date' });
    await expect(dates.getByRole('link', { name: 'Today' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByTestId('supply-bar')).toHaveCount(8);

    await page
      .getByRole('navigation', { name: 'Chart range' })
      .getByRole('link', { name: '30 days' })
      .click();
    await expect(page).toHaveURL(/days=30/);
    await expect(page.getByTestId('supply-bar')).toHaveCount(30);

    // The second chip is tomorrow; the chart keeps its range and ends on that date.
    await dates.getByRole('link').nth(1).click();
    await expect(page).toHaveURL(/date=\d{4}-\d{2}-\d{2}&days=30/);
    await expect(page.getByTestId('supply-bar')).toHaveCount(30);
    await expect(page.getByText("Today's business date is")).toBeVisible();
    await expect(page.getByTestId('recent-updates')).toBeVisible();
    await expect(page.getByTestId('needs-attention')).toBeVisible();
  });
});

test.describe('finance: overview', () => {
  test.use({ storageState: storageStateFor('finance') });

  test('has the feed but no supply chart', async ({ page }) => {
    await page.goto('/overview');
    await expect(page.getByTestId('recent-updates')).toBeVisible();
    await expect(page.getByTestId('supply-chart')).toHaveCount(0);
    await expect(
      page.getByTestId('recent-updates').getByRole('link', { name: 'Audit', exact: true }),
    ).toHaveCount(0);
  });
});

test.describe('super admin: overview', () => {
  test.use({ storageState: storageStateFor('super') });

  test('the feed links to the full Audit history', async ({ page }) => {
    await page.goto('/overview');
    const feed = page.getByTestId('recent-updates');
    await feed.getByRole('link', { name: 'Audit', exact: true }).click();
    await expect(page).toHaveURL(/\/audit/);
  });
});
