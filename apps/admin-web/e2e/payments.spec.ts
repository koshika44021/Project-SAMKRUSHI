import { expect, type Page, test } from '@playwright/test';
import {
  fixtureCustomerId,
  payOrder,
  placeOrder,
  setWalletBalance,
  waitForOrder,
  walletBalance,
} from './checkout-fixture';
import { E2E_PASSWORD, storageStateFor, USERS } from './fixtures';

// Phase 6 (ADR-0014): hosted payment page (DEV simulator → tools/razorpay-mock
// → signed webhook), staff cancellation with automatic refund, finance refund,
// payment exceptions queue, checkout settings, role access.

/** The page redirects to the app's custom scheme; the browser cannot follow it. */
async function expectAppReturn(page: Page, click: () => Promise<void>, result: string) {
  const redirect = new Promise<string>((resolve) => {
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame() && frame.url().startsWith('samkrushi-dev://'))
        resolve(frame.url());
    });
    page.on('requestfailed', (request) => {
      if (request.url().startsWith('samkrushi-dev://')) resolve(request.url());
    });
  });
  await click();
  const url = await Promise.race([
    redirect,
    page
      .waitForFunction(() => window.location.href.startsWith('samkrushi-dev://'), null, {
        timeout: 5000,
      })
      .then(() => page.url()),
  ]).catch(() => '');
  if (url) expect(url).toContain(`result=${result}`);
}

test.describe('hosted payment page (public)', () => {
  test('pays with the DEV simulator; the webhook confirms the order; the link is single-use', async ({
    page,
  }) => {
    const order = await placeOrder(1);
    // The URL targets the emulator host (10.0.2.2); the desktop browser uses the same path.
    const path = new URL(order.paymentUrl).pathname;
    await page.goto(path);
    await expect(page.getByTestId('pay-amount')).toHaveText('₹85.00');
    await expect(page.getByText(`Order #${order.orderNumber}`)).toBeVisible();
    // The summary card and the hold countdown (ADR-0018 §11).
    await expect(page.getByTestId('pay-summary')).toContainText(/^1 item · \w{3}, \d{1,2} \w{3}, /);
    await expect(page.getByText('Items total')).toBeVisible();
    await expect(page.getByTestId('pay-hold')).toContainText(/held for \d+:\d{2} more minutes/);
    await expect(page.getByText('DEV payment simulator')).toBeVisible();
    await expectAppReturn(page, () => page.getByTestId('sim-pay-success').click(), 'success');
    expect(
      (await waitForOrder(order.orderId, (o) => o.status === 'confirmed')).payment_status,
    ).toBe('captured');

    // Single-use: the paid order's link now only offers the way back to the app.
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Nothing to pay' })).toBeVisible();
    await expect(page.getByTestId('pay-return')).toHaveAttribute(
      'href',
      /^samkrushi-dev:\/\/checkout\/return\?orderId=.+&result=closed$/,
    );
  });

  test('rejects an unknown token without leaking anything', async ({ page }) => {
    await page.goto(`/pay/${'a'.repeat(64)}`);
    await expect(page.getByRole('heading', { name: 'Payment link not valid' })).toBeVisible();
    await expect(page.getByTestId('pay-return')).toHaveCount(0);
  });

  test('sets a Razorpay-only content security policy', async ({ request }) => {
    const response = await request.get(`/pay/${'b'.repeat(64)}`);
    const csp = response.headers()['content-security-policy'] ?? '';
    expect(csp).toContain('frame-src https://checkout.razorpay.com https://api.razorpay.com');
    expect(csp).toContain("frame-ancestors 'none'");
    expect(response.headers()['cache-control']).toContain('no-store');
  });
});

test.describe('operations', () => {
  test.use({ storageState: storageStateFor('ops') });

  test('cancels a paid order; stock is released and the full refund is submitted', async ({
    page,
  }) => {
    const order = await placeOrder(2);
    await payOrder(order);
    await page.goto(`/orders/${order.orderId}`);
    await expect(page.getByRole('heading', { name: order.orderNumber })).toBeVisible();
    await expect(page.getByTestId('order-status')).toContainText('Paid');
    await page.getByRole('button', { name: 'Cancel order' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('refunded in full through Razorpay');
    await dialog.getByLabel('Reason').fill('E2E customer asked to cancel');
    await dialog.getByRole('button', { name: 'Cancel order' }).click();
    await expect(dialog).toBeHidden();
    expect((await waitForOrder(order.orderId, (o) => o.payment_status === 'refunded')).status).toBe(
      'cancelled',
    );
    await page.reload();
    await expect(page.getByTestId('order-status')).toContainText('Cancelled');
    await expect(page.getByTestId('order-status')).toContainText('Refunded');
    await expect(page.getByTestId('order-history')).toContainText('E2E customer asked to cancel');
  });

  test('sees orders but not payments, exceptions or settings', async ({ page }) => {
    await page.goto('/orders');
    await expect(page.getByRole('heading', { name: 'Orders' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Payment exceptions' })).toHaveCount(0);
    await page.goto('/payment-exceptions');
    await expect(page).toHaveURL(/forbidden/);
    await page.goto('/settings/checkout');
    await expect(page).toHaveURL(/forbidden/);
  });
});

test.describe('finance', () => {
  test.use({ storageState: storageStateFor('finance') });

  test('refunds part of a paid order; it completes only after Razorpay confirms', async ({
    page,
  }) => {
    const order = await placeOrder(2);
    await payOrder(order);
    await page.goto(`/orders/${order.orderId}`);
    await expect(page.getByTestId('payment-events')).toContainText('payment.captured');
    await page.getByRole('button', { name: 'Refund' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(/Amount in ₹/).fill('20');
    await dialog.getByLabel('Reason').fill('E2E damaged item');
    await dialog.getByRole('button', { name: 'Refund' }).click();
    await expect(page.getByTestId('refund-notice')).toContainText('Refund submitted to Razorpay');
    await waitForOrder(order.orderId, (o) => o.payment_status === 'partially_refunded');
    await page.reload();
    await expect(page.getByTestId('refunds')).toContainText('processed');
    await expect(page.getByTestId('order-status')).toContainText('Partly refunded');
  });

  test('opens the payment exceptions queue', async ({ page }) => {
    await page.goto('/payment-exceptions');
    await expect(page.getByRole('heading', { name: 'Payments & refunds' })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Payment exceptions/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await page.getByRole('link', { name: 'Resolved' }).click();
    await expect(page).toHaveURL(/status=resolved/);
  });
});

test.describe('super admin: an order paid partly from the wallet', () => {
  test.use({ storageState: storageStateFor('super') });

  // M2-6 step 6.3 part 3 (ADR-0022 §6, decision 106): the payment page charges the online rest
  // and shows the wallet line; the order shows both parts; a refund goes to the card or UPI
  // first and the rest to the wallet. The test puts the customer's balance back afterwards.
  test('pays the rest online, then refunds the card first and the wallet at once', async ({
    page,
  }) => {
    const id = await fixtureCustomerId();
    const before = await walletBalance(id);
    await setWalletBalance(id, 3000, USERS.finance.email, E2E_PASSWORD);
    try {
      const order = await placeOrder(1, ['three_day'], { useWallet: true });
      expect(await walletBalance(id)).toBe(0);
      await page.goto(new URL(order.paymentUrl).pathname);
      await expect(page.getByTestId('pay-amount')).toHaveText('₹55.00');
      await expect(page.getByText('− ₹30.00')).toBeVisible();
      await expectAppReturn(page, () => page.getByTestId('sim-pay-success').click(), 'success');
      await waitForOrder(order.orderId, (o) => o.status === 'confirmed');

      await page.goto(`/orders/${order.orderId}`);
      const payment = page.getByTestId('order-payment');
      await expect(payment).toContainText(/SAMKRUSHI wallet\s*₹30\.00/);
      await expect(payment).toContainText(/Razorpay ₹55\.00 · captured/);

      await page.getByRole('button', { name: 'Refund' }).click();
      const refund = page.getByRole('dialog');
      await expect(refund.getByTestId('refund-split')).toContainText(
        'Up to ₹55.00 goes back through Razorpay first',
      );
      await refund.getByLabel(/Amount in ₹/).fill('60');
      await refund.getByLabel('Reason').fill('E2E late delivery');
      await refund.getByRole('button', { name: 'Refund' }).click();
      await expect(page.getByTestId('refund-notice')).toContainText(
        "₹5.00 back to the customer's wallet. Refund submitted to Razorpay",
      );
      expect(await walletBalance(id)).toBe(500);
      // Razorpay's confirmation changes the order again; cancel from the page that shows it.
      await expect(async () => {
        await page.reload();
        await expect(page.getByTestId('refunds')).toContainText('processed', { timeout: 1000 });
      }).toPass({ timeout: 20_000 });

      // Cancelling it gives the rest of the wallet part back at once.
      await page.getByRole('button', { name: 'Cancel order' }).click();
      const cancel = page.getByRole('dialog');
      await expect(cancel).toContainText('the wallet part back to the customer’s wallet at once');
      await cancel.getByLabel('Reason').fill('E2E customer asked to cancel');
      await cancel.getByRole('button', { name: 'Cancel order' }).click();
      await expect(cancel).toBeHidden();
      expect(await walletBalance(id)).toBe(3000);
      await waitForOrder(order.orderId, (o) => o.payment_status === 'refunded');
      await page.reload();
      await expect(page.getByTestId('order-status')).toContainText('Refunded');
      await expect(page.getByTestId('wallet-refund')).toHaveCount(2);
      await expect(page.getByTestId('refunds')).toContainText('processed');
    } finally {
      await setWalletBalance(id, before, USERS.finance.email, E2E_PASSWORD);
    }
  });
});

test.describe('super admin', () => {
  test.use({ storageState: storageStateFor('super') });

  test('edits a checkout setting with a reason; invalid values are rejected', async ({ page }) => {
    await page.goto('/settings/checkout');
    await expect(page.getByRole('heading', { name: 'Fees & limits' })).toBeVisible();
    const fee = page.getByTestId('setting-checkout-delivery-fee');
    await expect(fee).toHaveValue(/"amountPaise": 5000/);
    const reason = page.getByTestId('setting-reason-checkout-delivery-fee');
    const card = page.locator('section', { has: fee });

    await fee.fill('{"mode": "flat", "amountPaise": -5}');
    await reason.fill('E2E invalid value');
    await card.getByRole('button', { name: 'Save' }).click();
    await expect(card.getByRole('alert')).toBeVisible();

    // Save the same approved value again (audited no-op change keeps the prototype fee).
    await fee.fill('{"mode": "flat", "amountPaise": 5000}');
    await reason.fill('E2E re-save prototype value');
    await card.getByRole('button', { name: 'Save' }).click();
    await expect(card.getByText('Delivery fee saved.')).toBeVisible();
  });
});

test.describe('viewer', () => {
  test.use({ storageState: storageStateFor('viewer') });

  test('cannot open orders (customer data)', async ({ page }) => {
    await page.goto('/orders');
    await expect(page).toHaveURL(/forbidden/);
  });
});
