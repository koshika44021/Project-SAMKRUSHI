import { expect, test } from '@playwright/test';
import { closeTicket, openTicketForNewCustomer } from './checkout-fixture';
import { storageStateFor } from './fixtures';

// M2-2 step 2.5 (ADR-0018 §5): the Customers list and detail, Account deletions as a tab, and
// global search results that open a customer. Each test makes its own customer.

test.describe('super admin: customers', () => {
  test.use({ storageState: storageStateFor('super') });

  test('finds a customer and opens the detail with the support chat and the family note', async ({
    page,
  }) => {
    const customer = await openTicketForNewCustomer('list');
    try {
      await page.goto('/overview');
      await page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link', { name: /^Customers/ })
        .click();
      await expect(page).toHaveURL(/\/customers$/);
      await expect(page.getByTestId('tab-customers')).toHaveAttribute('aria-current', 'page');
      await expect(page.getByTestId('tab-account-deletions')).toBeVisible();

      await page.getByRole('textbox', { name: 'Search customers' }).fill(customer.name);
      await page.getByRole('button', { name: 'Search', exact: true }).click();
      const row = page
        .getByTestId('customers')
        .getByRole('row', { name: new RegExp(customer.name) });
      await expect(row).toContainText('No orders yet');
      await expect(row).toContainText('Active');

      await row.getByRole('link', { name: customer.name }).click();
      await expect(page).toHaveURL(new RegExp(`/customers/${customer.userId}$`));
      await expect(page.getByRole('heading', { level: 1, name: customer.name })).toBeVisible();
      await expect(page.getByTestId('customer-orders')).toHaveText('0');
      await expect(page.getByTestId('customer-support-chats')).toContainText(customer.ticketNumber);
      await expect(page.getByText(/Family details are visible only to the customer/)).toBeVisible();
    } finally {
      await closeTicket(customer.id);
    }
  });

  test('a customer in global search opens the customer page', async ({ page }) => {
    const customer = await openTicketForNewCustomer('search');
    try {
      await page.goto('/overview');
      await page.keyboard.press('Control+k');
      const dialog = page.getByRole('dialog', { name: 'Search' });
      await dialog.getByRole('textbox', { name: 'Search' }).fill(customer.name);
      await dialog.getByRole('link', { name: new RegExp(customer.name) }).click();
      await expect(page).toHaveURL(new RegExp(`/customers/${customer.userId}$`));
      await expect(page.getByRole('heading', { level: 1, name: customer.name })).toBeVisible();
    } finally {
      await closeTicket(customer.id);
    }
  });
});

test.describe('operations: customers', () => {
  test.use({ storageState: storageStateFor('ops') });

  test('opens a customer without support chats and has no Account deletions tab', async ({
    page,
  }) => {
    const customer = await openTicketForNewCustomer('ops');
    try {
      await page.goto(`/customers/${customer.userId}`);
      await expect(page.getByRole('heading', { level: 1, name: customer.name })).toBeVisible();
      await expect(page.getByTestId('customer-profile')).toContainText('Active');
      await expect(page.getByTestId('customer-support-chats')).toHaveCount(0);
      await page.goto('/customers');
      await expect(page.getByTestId('tab-customers')).toBeVisible();
      await expect(page.getByTestId('tab-account-deletions')).toHaveCount(0);
    } finally {
      await closeTicket(customer.id);
    }
  });
});

test.describe('support: customers', () => {
  test.use({ storageState: storageStateFor('support') });

  test('account deletions sit under Customers', async ({ page }) => {
    await page.goto('/account-deletions');
    await expect(page.getByRole('heading', { level: 1, name: 'Customers' })).toBeVisible();
    await expect(page.getByTestId('tab-account-deletions')).toHaveAttribute('aria-current', 'page');
    await expect(
      page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Customers/ }),
    ).toHaveAttribute('aria-current', 'page');
    await page.getByTestId('tab-customers').click();
    await expect(page).toHaveURL(/\/customers$/);
  });
});

test.describe('viewer: customers', () => {
  test.use({ storageState: storageStateFor('viewer') });

  test('has no Customers item and cannot open the page', async ({ page }) => {
    await page.goto('/farmers');
    await expect(
      page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Customers/ }),
    ).toHaveCount(0);
    await page.goto('/customers');
    await expect(page).toHaveURL(/forbidden/);
  });
});
