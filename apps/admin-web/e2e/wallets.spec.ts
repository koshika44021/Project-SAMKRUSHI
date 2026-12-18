import { expect, test } from '@playwright/test';
import { fixtureCustomerId, walletBalance } from './checkout-fixture';
import { runId, storageStateFor } from './fixtures';

// M2-6 step 6.1 (ADR-0022 §6; designs m2-admin 03, 04, 22, 23): finance adds a credit from the
// customer page and records a payout of the whole balance on Payments & refunds › Wallets, each
// with a reason (decisions 80, 81). Operations see the wallet card but can't adjust it. The
// ledger is append-only, so the test leaves the wallet at ₹0 rather than removing entries.
test.describe.configure({ mode: 'serial' });

const rupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

test.describe('finance: wallets', () => {
  test.use({ storageState: storageStateFor('finance') });

  test('adds a credit with a reason, then records a payout of the whole balance', async ({
    page,
  }) => {
    const id = await fixtureCustomerId();
    const before = await walletBalance(id);

    await page.goto(`/customers/${id}`);
    const card = page.getByTestId('customer-wallet');
    await expect(card).toContainText(`Balance ${rupees(before)}`);
    await page.getByRole('button', { name: 'Adjust wallet' }).click();
    const drawer = page.getByRole('dialog');
    await expect(drawer.getByRole('radio', { name: 'Add credit' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await drawer.getByLabel('Amount in ₹').fill('64');
    await expect(drawer.getByTestId('wallet-balance-preview')).toContainText(rupees(before + 6400));
    await drawer.getByRole('button', { name: 'Add ₹64.00 credit' }).click();
    await expect(drawer.getByText('Give a reason (at least 3 characters)')).toBeVisible();
    await drawer.getByLabel('Reason').fill(`E2E delivery failed ${runId}`);
    await drawer.getByRole('button', { name: 'Add ₹64.00 credit' }).click();
    await expect(drawer).toBeHidden();
    await expect(card).toContainText(`Balance ${rupees(before + 6400)}`);
    await expect(card).toContainText('Credit added');
    await expect(card).toContainText('+₹64.00');

    // Customers › Wallet balance lists the customer while the wallet holds money.
    await page.goto('/customers?tab=wallet&q=9999900003');
    await expect(page.getByTestId('customers')).toContainText(rupees(before + 6400));

    await page.goto(`/customers/${id}`);
    await page.getByRole('link', { name: 'Full ledger' }).click();
    await expect(page).toHaveURL(new RegExp(`/payments/wallets\\?customer=${id}$`));
    const ledger = page.getByTestId('wallet-ledger');
    await expect(ledger).toContainText(`E2E delivery failed ${runId}`);
    await expect(ledger).toContainText('by E2E Finance');

    const balance = before + 6400;
    await ledger.getByRole('button', { name: 'Adjust balance' }).click();
    await drawer.getByRole('radio', { name: 'Record payout' }).click();
    await drawer.getByLabel('Amount in ₹').fill(((balance + 100) / 100).toFixed(2));
    await drawer.getByLabel('Reason').fill(`E2E paid by UPI ${runId}`);
    await drawer.getByRole('button', { name: /^Record ₹[\d,.]+ payout$/ }).click();
    await expect(drawer.getByText('The payout is more than the balance')).toBeVisible();
    await drawer.getByLabel('Amount in ₹').fill((balance / 100).toFixed(2));
    await expect(drawer.getByTestId('wallet-balance-preview')).toContainText('₹0.00');
    await drawer.getByRole('button', { name: `Record ${rupees(balance)} payout` }).click();
    await expect(drawer).toBeHidden();
    await expect(ledger).toContainText('· ₹0.00');
    await expect(ledger).toContainText('Payout recorded');
    expect(await walletBalance(id)).toBe(0);
    await expect(page.getByTestId('tab-wallets')).toBeVisible();
  });
});

test.describe('operations: wallets', () => {
  test.use({ storageState: storageStateFor('ops') });

  test('sees the wallet card but cannot adjust it or open Wallets', async ({ page }) => {
    const id = await fixtureCustomerId();
    await page.goto(`/customers/${id}`);
    await expect(page.getByTestId('customer-wallet')).toContainText('Payout recorded');
    await expect(page.getByRole('button', { name: 'Adjust wallet' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Full ledger' })).toHaveCount(0);
    await page.goto('/payments/wallets');
    await expect(page).toHaveURL(/forbidden/);
  });
});

test.describe('viewer: wallets', () => {
  test.use({ storageState: storageStateFor('viewer') });

  test('cannot open Wallets', async ({ page }) => {
    await page.goto('/payments/wallets');
    await expect(page).toHaveURL(/forbidden/);
  });
});
