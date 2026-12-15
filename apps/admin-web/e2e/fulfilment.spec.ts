import { expect, test } from '@playwright/test';
import {
  deliveryCode,
  FIXTURE_DATE,
  FIXTURE_SLOT,
  payOrder,
  type PlacedOrder,
  placeOrder,
  receiveStock,
  waitForOrder,
} from './checkout-fixture';
import { E2E_PASSWORD, storageStateFor, USERS } from './fixtures';

// Phase 7 (ADR-0015) with packs (M2-5, ADR-0021 §6): a two-pack order is packed pack by pack
// (one line short → automatic refund), gets one label per pack, shows by pack in the orders
// list and the order detail, goes over the dispatch board (assign a rider) and the rider
// route (start, wrong code refused, delivery with the customer's code); role access.
// Serial: one order flows through every role.
test.describe.configure({ mode: 'serial' });

let order: PlacedOrder;

test.describe('operations: picking & packing', () => {
  test.use({ storageState: storageStateFor('ops') });

  test('packs a two-pack order pack by pack; the short item is removed and refunded', async ({
    page,
  }) => {
    // This order packs 3 kg; the 4 kg left are for the orders the later specs place.
    await receiveStock(7, USERS.ops.email, E2E_PASSWORD);
    order = await placeOrder(2, ['three_day', 'five_day']);
    await payOrder(order);
    await page.goto(`/picking?date=${FIXTURE_DATE}&slot=${FIXTURE_SLOT}&order=${order.orderId}`);
    const panel = page.getByTestId('packing-panel');
    await expect(panel).toContainText(`Packing · ${order.orderNumber}`);
    await expect(panel).toContainText('E2E Checkout Customer · E2E Locality · 2 packs');
    await expect(panel.getByTestId('packing-pack-three_day')).toContainText(
      '1 item · label 1 of 2',
    );
    await expect(panel.getByTestId('packing-pack-five_day')).toContainText('1 item · label 2 of 2');
    await expect(page.getByTestId('pick-list')).toContainText('E2E P6 Onion (DEV)');

    await panel.getByRole('button', { name: 'Start picking' }).click();
    // Wait for the refreshed panel (new version) before packing.
    await expect(panel.getByRole('button', { name: 'Start picking' })).toHaveCount(0);
    const five = panel.getByTestId('packing-pack-five_day');
    await five.getByRole('checkbox').click();
    await five.getByLabel(/ordered 2/).fill('1');
    await expect(panel).toContainText('1 item short: ₹35.00 is removed from the order');
    await panel.getByRole('button', { name: 'Pack order' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('2 packs, each with its label');
    await expect(dialog).toContainText('1 short · ₹35.00');
    await dialog.getByRole('button', { name: 'Confirm packed' }).click();
    // A packed order leaves the queue, so check the outcome.
    await expect(page.getByTestId(`picking-order-${order.orderNumber}`)).toHaveCount(0);
    expect(
      (await waitForOrder(order.orderId, (o) => o.payment_status === 'partially_refunded')).status,
    ).toBe('packed');
  });

  test('prints one label per pack', async ({ page }) => {
    await page.goto(`/picking/print?kind=labels&order=${order.orderId}`);
    await expect(page.getByTestId('pack-labels').getByRole('listitem')).toHaveCount(2);
    const first = page.getByTestId(`pack-label-${order.orderNumber}-1`);
    await expect(first).toContainText('3-day pack');
    await expect(first).toContainText('1 of 2');
    await expect(first).toContainText('E2E Checkout Customer');
    await expect(first).toContainText('E2E Locality');
    const second = page.getByTestId(`pack-label-${order.orderNumber}-2`);
    await expect(second).toContainText('5-day pack');
    await expect(second).toContainText('2 of 2');
  });

  test('finds the order by date, pack and number, and shows it by pack', async ({ page }) => {
    await page.goto(`/orders?date=${FIXTURE_DATE}&pack=five_day&q=${order.orderNumber}`);
    await expect(page.getByText(/^Delivery date .+ · \d+ orders? · \d+ packs? · /)).toBeVisible();
    const rows = page.getByTestId('orders').getByRole('row');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('3-day · 1');
    await expect(rows.first()).toContainText('5-day · 1');
    await rows.first().getByRole('link', { name: order.orderNumber }).click();

    await expect(page.getByRole('heading', { name: order.orderNumber })).toBeVisible();
    const packs = page.getByTestId('order-packs');
    await expect(packs).toContainText('3-day pack');
    await expect(packs).toContainText('5-day pack');
    await expect(packs).toContainText('Packed 1 of 2');
    await expect(packs).toContainText(/Packed \d{1,2}:\d{2} [ap]m/);
    const delivery = page.getByTestId('order-fulfilment');
    await expect(delivery).toContainText('Packed short: ₹35.00 removed, no substitution');
    await expect(delivery).toContainText('2 labels');
    await expect(page.getByTestId('order-payment')).toContainText('5-day pack');
    await expect(page.getByTestId('order-payment')).toContainText('Removed at packing');
    await expect(page.getByTestId('order-history')).toContainText('Packed (2 packs)');
    await expect(page.getByRole('link', { name: 'Pack labels' })).toHaveAttribute(
      'href',
      `/picking/print?kind=labels&order=${order.orderId}`,
    );
  });
});

test.describe('dispatch: board', () => {
  test.use({ storageState: storageStateFor('dispatch') });

  test('assigns the packed order to a rider', async ({ page }) => {
    await page.goto(`/dispatch?date=${FIXTURE_DATE}&slot=${FIXTURE_SLOT}`);
    const card = page.getByTestId(`dispatch-${order.orderNumber}`);
    await expect(card).toBeVisible();
    await expect(page.getByTestId(`dispatch-packs-${order.orderNumber}`)).toContainText(
      '3-day · 1',
    );
    await expect(page.getByTestId(`dispatch-packs-${order.orderNumber}`)).toContainText(
      '5-day · 1',
    );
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
    await expect(page.getByTestId('rider-pack-count')).toContainText(/\d+ packs?/);
    await page.getByTestId(`rider-stop-${order.orderNumber}`).click();
    await expect(page.getByTestId('rider-stop-packs')).toHaveText(
      '2 packs: 3-day pack, 5-day pack',
    );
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

test.describe('operations: the delivered order', () => {
  test.use({ storageState: storageStateFor('ops') });

  test('shows the rider, the verified code and the timeline', async ({ page }) => {
    await page.goto(`/orders/${order.orderId}`);
    await expect(page.getByTestId('order-status')).toContainText('Delivered');
    const delivery = page.getByTestId('order-fulfilment');
    await expect(delivery).toContainText(USERS.rider.name);
    await expect(delivery).toContainText(/Verified at \d{1,2}:\d{2} [ap]m/);
    const history = page.getByTestId('order-history');
    await expect(history).toContainText('Paid and confirmed');
    await expect(history).toContainText(`Out for delivery`);
    await expect(history).toContainText('code verified');
  });
});

test.describe('viewer', () => {
  test.use({ storageState: storageStateFor('viewer') });

  test('reads the picking queue but not labels or the dispatch board (customer data)', async ({
    page,
  }) => {
    await page.goto(`/picking?date=${FIXTURE_DATE}`);
    await expect(page.getByRole('heading', { name: 'Picking & packing' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pack order' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Pack labels' })).toHaveCount(0);
    await page.goto(`/picking/print?date=${FIXTURE_DATE}`);
    await expect(page.getByRole('heading', { name: /^Pick list/ })).toBeVisible();
    await page.goto(`/picking/print?kind=labels&date=${FIXTURE_DATE}`);
    await expect(page).toHaveURL(/forbidden/);
    await page.goto('/dispatch');
    await expect(page).toHaveURL(/forbidden/);
  });
});
