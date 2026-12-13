import { expect, test } from '@playwright/test';
import { failedRefundFor, payOrder, placeOrder } from './checkout-fixture';
import { storageStateFor } from './fixtures';

// M2-2 step 2.8 (ADR-0018 §9): the Payments and Refunds tabs of Payments & refunds.
// Needs `supabase functions serve` and `pnpm dev:payments`, like the checkout tests.

test.describe('finance: payments & refunds', () => {
  test.use({ storageState: storageStateFor('finance') });

  test('a paid order shows in Payments and its failed refund in Refunds', async ({ page }) => {
    const order = await placeOrder();
    await payOrder(order);
    await failedRefundFor(order.orderId);

    await page.goto('/overview');
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Payments & refunds' })
      .click();
    await expect(page).toHaveURL(/\/payments$/);
    await expect(page.getByTestId('tab-payments')).toHaveAttribute('aria-current', 'page');
    await page
      .getByRole('navigation', { name: 'Payment status' })
      .getByRole('link', { name: /^Paid/ })
      .click();
    await expect(page).toHaveURL(/status=captured/);
    const payment = page
      .getByTestId('payments')
      .getByRole('row', { name: new RegExp(order.orderNumber) });
    await expect(payment).toContainText('Paid');

    await page.getByTestId('tab-refunds').click();
    await expect(page).toHaveURL(/\/payments\/refunds$/);
    await page
      .getByRole('navigation', { name: 'Refund status' })
      .getByRole('link', { name: /^Failed/ })
      .click();
    const refund = page
      .getByTestId('refunds')
      .getByRole('row', { name: new RegExp(order.orderNumber) })
      .first();
    await expect(refund).toContainText('E2E provider error');
    await refund.getByRole('link', { name: order.orderNumber }).click();
    await expect(page).toHaveURL(new RegExp(`/orders/${order.orderId}$`));
  });
});

test.describe('operations: payments & refunds', () => {
  test.use({ storageState: storageStateFor('ops') });

  test('cannot open Payments or Refunds', async ({ page }) => {
    await page.goto('/payments');
    await expect(page).toHaveURL(/forbidden/);
    await page.goto('/payments/refunds');
    await expect(page).toHaveURL(/forbidden/);
  });
});
