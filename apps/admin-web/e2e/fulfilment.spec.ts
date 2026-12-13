import { expect, test } from '@playwright/test';
import {
  deliveryCode,
  FIXTURE_DATE,
  payOrder,
  type PlacedOrder,
  placeOrder,
  receiveStock,
  waitForOrder,
} from './checkout-fixture';
import { E2E_PASSWORD, storageStateFor, USERS } from './fixtures';

// Phase 7 (ADR-0015): picking & packing (short pack → automatic refund),
// dispatch board (assign a rider), rider route (start, wrong code refused,
// delivery with the customer's code), role access. Serial: one order flows
// through every role.
test.describe.configure({ mode: 'serial' });

let order: PlacedOrder;

test.describe('operations: picking & packing', () => {
  test.use({ storageState: storageStateFor('ops') });

  test('starts picking and packs short; the missing item is removed and refunded', async ({
    page,
  }) => {
    await receiveStock(5, USERS.ops.email, E2E_PASSWORD);
    order = await placeOrder(2);
    await payOrder(order);
    await page.goto(`/picking?date=${FIXTURE_DATE}`);
    const card = page.locator('section', { hasText: order.orderNumber });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Start picking' }).click();
    // Wait for the refreshed card (new version) before packing.
    await expect(card.getByRole('button', { name: 'Start picking' })).toHaveCount(0);
    await card.getByRole('button', { name: 'Pack' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(/ordered 2/).fill('1');
    await dialog.getByRole('button', { name: 'Confirm packed' }).click();
    // A packed order leaves the pick list (its notice goes with the card), so check the outcome.
    await expect(card).toHaveCount(0);
    expect(
      (await waitForOrder(order.orderId, (o) => o.payment_status === 'partially_refunded')).status,
    ).toBe('packed');
  });
});

test.describe('dispatch: board', () => {
  test.use({ storageState: storageStateFor('dispatch') });

  test('assigns the packed order to a rider', async ({ page }) => {
    await page.goto(`/dispatch?date=${FIXTURE_DATE}`);
    const card = page.getByTestId(`dispatch-${order.orderNumber}`);
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Assign' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Rider').selectOption({ label: USERS.rider.name });
    await dialog.getByRole('button', { name: 'Assign' }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.locator('section', { hasText: 'Assigned' }).getByTestId(`dispatch-${order.orderNumber}`),
    ).toBeVisible();
  });

  test('cannot open picking & packing actions or payments', async ({ page }) => {
    await page.goto('/picking');
    await expect(page).toHaveURL(/forbidden/);
    await page.goto('/payment-exceptions');
    await expect(page).toHaveURL(/forbidden/);
  });
});

test.describe('rider route', () => {
  test.use({ storageState: storageStateFor('rider') });

  test('starts the delivery, a wrong code is refused, the customer code delivers', async ({
    page,
  }) => {
    await page.goto('/rider');
    await page.getByTestId(`rider-stop-${order.orderNumber}`).click();
    await expect(page.getByText(/Paid online/)).toBeVisible();
    await page.getByTestId('rider-start').click();
    await expect(page.getByTestId('rider-code')).toBeVisible();
    expect((await waitForOrder(order.orderId, (o) => o.status === 'out_for_delivery')).status).toBe(
      'out_for_delivery',
    );

    const code = await deliveryCode(order.orderId);
    await page.getByTestId('rider-code').fill(code === '0000' ? '1111' : '0000');
    await page.getByTestId('rider-deliver').click();
    await expect(page.getByText(/That code doesn't match/)).toBeVisible();
    await page.getByTestId('rider-code').fill(code);
    await page.getByTestId('rider-deliver').click();
    await expect(page.getByTestId('rider-delivered')).toContainText(/^Delivered · Today, /);
    expect((await waitForOrder(order.orderId, (o) => o.status === 'delivered')).status).toBe(
      'delivered',
    );
  });

  test('cannot open the dashboard', async ({ page }) => {
    await page.goto('/orders');
    await expect(page).toHaveURL(/\/rider/);
  });
});

test.describe('viewer', () => {
  test.use({ storageState: storageStateFor('viewer') });

  test('reads the picking queue but not the dispatch board (customer addresses)', async ({
    page,
  }) => {
    await page.goto(`/picking?date=${FIXTURE_DATE}`);
    await expect(page.getByRole('heading', { name: 'Picking & packing' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pack' })).toHaveCount(0);
    await page.goto('/dispatch');
    await expect(page).toHaveURL(/forbidden/);
  });
});
