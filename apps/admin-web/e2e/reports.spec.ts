import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import {
  deliverOrder,
  failedNotification,
  payOrder,
  type PlacedOrder,
  placeOrder,
  receiveStock,
  skipNotification,
} from './checkout-fixture';
import { E2E_PASSWORD, runId, storageStateFor, USERS } from './fixtures';

// Phase 9 (ADR-0017): finance expenses and reports with CSV export, System
// health and the Overview badge, publishing a policy to the public legal
// pages, role access. Serial: one delivered order feeds the reports.
test.describe.configure({ mode: 'serial' });

let order: PlacedOrder;
let alertId = '';

test.describe('finance: expenses and reports', () => {
  test.use({ storageState: storageStateFor('finance') });

  test('records a daily expense', async ({ page }) => {
    const note = `E2E packaging ${runId}`;
    await page.goto('/reports/expenses');
    await page.getByLabel('Amount in ₹').fill('450');
    await page.getByLabel('Note').fill(note);
    await page.getByRole('button', { name: 'Record expense' }).click();
    await expect(page.getByTestId('expense-rows')).toContainText(note);
  });

  test('a delivered order appears in the reports and the CSV downloads', async ({ page }) => {
    await receiveStock(2, USERS.ops.email, E2E_PASSWORD);
    order = await placeOrder(1);
    await payOrder(order);
    await deliverOrder(order.orderId, USERS.ops.email, USERS.rider.email, E2E_PASSWORD);

    await page.goto('/reports');
    await expect(page.getByTestId('report-title')).toContainText('Daily sales');
    await expect(page.getByTestId('report-totals')).toBeVisible();

    await page.getByRole('link', { name: 'Product sales' }).click();
    await expect(page.getByTestId('report-rows')).toContainText('E2E P6 Onion (DEV)');

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('report-csv').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^samkrushi-product-sales-.+\.csv$/);
    const csv = await readFile(await download.path(), 'utf8');
    expect(csv.split(/\r?\n/)[0]).toContain('Product');
    expect(csv).toContain('E2E P6 Onion (DEV)');
  });

  test('cannot publish policies', async ({ page }) => {
    await page.goto('/settings/policies');
    await expect(page).toHaveURL(/forbidden/);
  });
});

test.describe('operations: system health', () => {
  test.use({ storageState: storageStateFor('ops') });

  test.afterAll(async () => {
    if (alertId) await skipNotification(alertId);
  });

  test('a failed notification shows on System health and as the Overview badge', async ({
    page,
  }) => {
    alertId = await failedNotification(order.orderId, runId);
    await page.goto('/system-health');
    await expect(page.getByTestId('health-notifications_failed')).toContainText('Needs attention');
    await expect(page.getByTestId('notifications-today')).toBeVisible();

    await page.goto('/overview');
    await expect(page.getByTestId('health-badge')).toContainText('Failed notifications (24 h)');
    await page
      .getByTestId('health-badge')
      .getByRole('link', { name: 'Open System health' })
      .click();
    await expect(page).toHaveURL(/\/system-health/);
  });

  test('cannot open finance reports or the CSV export', async ({ page }) => {
    await page.goto('/reports');
    await expect(page).toHaveURL(/forbidden/);
    const csv = await page.request.get(
      '/reports/csv?report=daily-sales&from=2026-01-01&to=2026-01-07',
    );
    expect(csv.status()).toBe(403);
  });
});

test.describe('support and viewer', () => {
  test.describe('support', () => {
    test.use({ storageState: storageStateFor('support') });
    test('cannot open System health', async ({ page }) => {
      await page.goto('/system-health');
      await expect(page).toHaveURL(/forbidden/);
    });
  });

  test.describe('viewer', () => {
    test.use({ storageState: storageStateFor('viewer') });
    test('cannot open reports or expenses', async ({ page }) => {
      await page.goto('/reports');
      await expect(page).toHaveURL(/forbidden/);
      await page.goto('/reports/expenses');
      await expect(page).toHaveURL(/forbidden/);
    });
  });
});

test.describe('super admin: policies', () => {
  test.use({ storageState: storageStateFor('super') });

  test('publishes the privacy policy; the public page shows it without signing in', async ({
    page,
    browser,
  }) => {
    const title = `E2E Privacy ${runId}`;
    await page.goto('/settings/policies');
    await page.getByLabel('Title').fill(title);
    await page
      .getByLabel('Approved text')
      .fill(`# What we collect\n\nE2E privacy text ${runId}.\n\n- Your phone number`);
    await page.getByLabel('Approved by / reason').fill('E2E approval');
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Publish now' }).click();
    await expect(page.getByRole('cell', { name: title })).toBeVisible();

    const visitor = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const publicPage = await visitor.newPage();
    await publicPage.goto('/privacy-policy');
    const section = publicPage.getByTestId('legal-privacy');
    await expect(section.getByRole('heading', { name: 'What we collect' })).toBeVisible();
    await expect(section).toContainText(`E2E privacy text ${runId}.`);
    await expect(section.getByRole('listitem')).toHaveText('Your phone number');

    // No terms are published by the E2E suite, so the page says so.
    await publicPage.goto('/terms');
    await expect(publicPage.getByTestId('legal-pending')).toHaveText(
      'Content pending founder/legal approval',
    );
    await publicPage.goto('/contact');
    await expect(publicPage.getByRole('heading', { name: 'Contact', level: 1 })).toBeVisible();
    await expect(publicPage).toHaveURL(/\/contact$/);
    await visitor.close();
  });
});
