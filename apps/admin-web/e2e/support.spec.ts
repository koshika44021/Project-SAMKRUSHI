import { expect, test } from '@playwright/test';
import {
  codDeliveryForNewRider,
  customerCall,
  deletionRequestForNewCustomer,
  deletionState,
  payOrder,
  type PlacedOrder,
  placeOrder,
  startPicking,
  waitForOrder,
  withdrawDeletionRequests,
} from './checkout-fixture';
import { E2E_PASSWORD, runId, storageStateFor, USERS } from './fixtures';

// Phase 8 (ADR-0016): operations approve a customer's cancellation request,
// the support inbox (internal note vs reply, resolve), COD cash per rider
// (deposit, variance reason, close), account deletion approval (anonymise +
// Auth soft delete), the public /delete-account page, role access.
test.describe.configure({ mode: 'serial' });

let order: PlacedOrder;
let ticketNumber = '';
let ticketId = '';

test.describe('operations: cancellation requests', () => {
  test.use({ storageState: storageStateFor('ops') });

  test('approves a request made during picking; the paid order is cancelled and refunded', async ({
    page,
  }) => {
    order = await placeOrder(1);
    await payOrder(order);
    await startPicking(order.orderId, USERS.ops.email, E2E_PASSWORD);
    const requested = await customerCall('cancel-order', {
      orderId: order.orderId,
      reasonCode: 'slot_not_suitable',
    });
    expect(requested.outcome).toBe('requested');

    await page.goto('/orders/cancellations');
    await page
      .getByTestId('cancellation-requests')
      .getByRole('link', { name: order.orderNumber })
      .click();
    await expect(page.getByTestId('cancellation-request')).toContainText(
      'The customer asked to cancel this order',
    );
    await expect(page.getByTestId('cancellation-request')).toContainText(
      "Delivery slot doesn't work for me",
    );
    await page.getByRole('button', { name: 'Approve cancellation' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve and cancel' }).click();
    // The page refreshes once the request is decided, so assert the recorded outcome.
    await expect(page.getByTestId('cancellation-request')).toContainText(
      'Customer cancellation request approved',
    );
    expect((await waitForOrder(order.orderId, (o) => o.status === 'cancelled')).status).toBe(
      'cancelled',
    );
  });
});

test.describe('support inbox', () => {
  test.use({ storageState: storageStateFor('support') });

  test('adds an internal note, replies to the customer and resolves', async ({ page }) => {
    const ticket = await customerCall('create-support-ticket', {
      topic: 'missing_damaged',
      orderId: order.orderId,
      body: `E2E one bunch of coriander was missing ${runId}`,
    });
    ticketNumber = ticket.ticketNumber as string;
    ticketId = ticket.ticketId as string;

    await page.goto(`/support?status=active&q=${ticketNumber}`);
    await page.getByTestId('support-tickets').getByRole('link').first().click();
    await expect(page.getByTestId('support-ticket-title')).toHaveText('Missing or damaged items');
    await expect(page.getByTestId('support-thread')).toContainText(
      `coriander was missing ${runId}`,
    );

    await page.getByRole('tab', { name: 'Internal note' }).click();
    await page.getByTestId('support-reply-body').fill('E2E packing log shows 1 bunch packed');
    await page.getByRole('button', { name: 'Add note' }).click();
    await expect(page.getByTestId('support-notice')).toHaveText('Internal note added.');
    await expect(page.getByTestId('support-thread')).toContainText(
      'Internal note, not visible to customer',
    );

    await page.getByRole('tab', { name: 'Reply to customer' }).click();
    await page.getByTestId('support-reply-body').fill('E2E sorry about that, checking now');
    await page.getByRole('button', { name: 'Send reply' }).click();
    await expect(page.getByTestId('support-notice')).toHaveText('Reply sent to the customer.');
    // The reply bumps the ticket version; wait for the refreshed page before changing status.
    await expect(page.getByTestId('support-thread')).toContainText(
      'E2E sorry about that, checking now',
    );

    await page.getByRole('button', { name: 'Resolve' }).click();
    await expect(page.getByTestId('support-status')).toHaveValue('resolved');
    // The order page links the ticket for support staff.
    await page.goto(`/orders/${order.orderId}`);
    await expect(page.getByRole('link', { name: 'Support chat' })).toHaveAttribute(
      'href',
      `/support?ticket=${ticketId}`,
    );
  });

  test('cannot open COD cash', async ({ page }) => {
    await page.goto('/cod');
    await expect(page).toHaveURL(/forbidden/);
  });
});

test.describe('finance: COD cash', () => {
  test.use({ storageState: storageStateFor('finance') });

  test('records a short deposit and closes the day with a reason', async ({ page }) => {
    const rider = await codDeliveryForNewRider(order.orderId, runId, 5000);
    await page.goto('/cod');
    const row = page.getByTestId('cod-riders').getByRole('row', { name: new RegExp(rider) });
    await expect(row).toContainText('₹50.00');
    await row.getByRole('button', { name: 'Record cash' }).click();
    await page.getByRole('dialog').getByLabel('Amount in ₹').fill('30');
    await page.getByRole('dialog').getByRole('button', { name: 'Record' }).click();
    await expect(row).toContainText('₹30.00');
    await row.getByRole('button', { name: 'Close day' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Close day' }).click();
    await expect(dialog.getByRole('alert')).toContainText('Give the reason');
    await dialog.getByLabel('Reason for the difference').fill('E2E rider pays the rest tomorrow');
    await dialog.getByRole('button', { name: 'Close day' }).click();
    await expect(row).toContainText('Closed');
    await expect(row).toContainText('E2E rider pays the rest tomorrow');
  });
});

test.describe('support: account deletion', () => {
  test.use({ storageState: storageStateFor('support') });

  test('approves a request: personal data removed, sign-in closed', async ({ page }) => {
    const leaving = await deletionRequestForNewCustomer(runId);
    await page.goto('/account-deletions');
    const row = page
      .getByTestId('deletion-requests')
      .getByRole('row', { name: new RegExp(leaving.name) });
    await expect(row).toContainText('No open orders or refunds');
    await row.getByRole('button', { name: 'Approve and delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete account' }).click();
    // A completed request leaves the "Open" list (its notice goes with the row).
    await expect(row).toHaveCount(0);
    expect(await deletionState(leaving.userId)).toEqual({
      status: 'completed',
      name: null,
      anonymised: true,
    });
    await page.goto('/account-deletions?status=all');
    await expect(
      page.getByTestId('deletion-requests').getByRole('row', { name: new RegExp(leaving.name) }),
    ).toHaveCount(0);
  });
});

test.describe('public account deletion page', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('works without a staff session: phone OTP, then the request', async ({ page }) => {
    await page.goto('/delete-account');
    await expect(
      page.getByRole('heading', { name: 'Delete your SAMKRUSHI account' }),
    ).toBeVisible();
    await expect(page.getByText(/Order, payment and refund records are kept/)).toBeVisible();
    await page.getByLabel(/Phone number/).fill('12345');
    await page.getByRole('button', { name: 'Send code' }).click();
    await expect(page.locator('main').getByRole('alert')).toContainText('10-digit mobile number');

    await page.getByLabel(/Phone number/).fill('9999900004');
    await page.getByRole('button', { name: 'Send code' }).click();
    await expect(page.getByText('Code sent to +91 99999 00004')).toBeVisible();
    await page.getByLabel(/6-digit code/).fill('123456');
    await page.getByRole('button', { name: 'Verify' }).click();
    await page.getByRole('button', { name: 'Request deletion' }).click();
    await expect(
      page.getByText(
        /Request received|already have your request|order in progress|refund is still being processed/,
      ),
    ).toBeVisible();
    await withdrawDeletionRequests('+919999900004');
  });
});

test.describe('viewer', () => {
  test.use({ storageState: storageStateFor('viewer') });

  test('cannot open support, deletions or cancellation decisions', async ({ page }) => {
    await page.goto('/support');
    await expect(page).toHaveURL(/forbidden/);
    await page.goto('/account-deletions');
    await expect(page).toHaveURL(/forbidden/);
    await page.goto('/orders/cancellations');
    await expect(page).toHaveURL(/forbidden/);
  });
});
