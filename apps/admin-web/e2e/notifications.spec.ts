import { expect, test } from '@playwright/test';
import {
  clearJobRun,
  closeTicket,
  failedJobRun,
  openTicketForNewCustomer,
} from './checkout-fixture';
import { storageStateFor } from './fixtures';

// M2-2 step 2.4 (ADR-0018 §6): the notifications bell, the sidebar counts, and the header Help
// contact (decision 94). Each test makes its own items through the service role and clears
// them again.

test.describe('super admin: notifications', () => {
  test.use({ storageState: storageStateFor('super') });

  test('a new support chat is unread, links to the chat and stays read after opening', async ({
    page,
  }) => {
    const ticket = await openTicketForNewCustomer('bell');
    try {
      await page.goto('/overview');
      await expect(page.getByTestId('notifications-dot')).toBeVisible();
      await expect(page.getByTestId('nav-count-support_ticket')).toBeVisible();

      await page.getByTestId('notifications-open').click();
      const panel = page.getByRole('dialog', { name: 'Notifications' });
      const row = panel.getByRole('link', { name: new RegExp(ticket.ticketNumber) });
      await expect(row).toHaveAttribute('data-unread', 'true');
      await expect(panel.getByRole('button', { name: /^Unread · \d+$/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      // Opening the panel marks the list seen, so the dot on the bell goes.
      await expect(page.getByTestId('notifications-dot')).toHaveCount(0);

      await row.click();
      await expect(page).toHaveURL(new RegExp(`/support\\?ticket=${ticket.id}$`));
      await expect(panel).toBeHidden();

      await page.reload();
      await page.getByTestId('notifications-open').click();
      await panel.getByRole('button', { name: 'All', exact: true }).click();
      await expect(
        panel.getByRole('link', { name: new RegExp(ticket.ticketNumber) }),
      ).toHaveAttribute('data-unread', 'false');
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
    } finally {
      await closeTicket(ticket.id);
    }
  });

  test('Help shows the tech support contact with call and WhatsApp links', async ({ page }) => {
    await page.goto('/overview');
    await page.getByRole('button', { name: 'Help' }).click();
    const help = page.getByRole('dialog', { name: 'Tech support' });
    // DEV placeholder from .env.local (decision 94); CI writes the same value.
    await expect(help.getByTestId('tech-support-phone')).toHaveText('+91 99999 99992');
    await expect(help.getByRole('link', { name: 'Call' })).toHaveAttribute(
      'href',
      'tel:+919999999992',
    );
    await expect(help.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute(
      'href',
      'https://wa.me/919999999992',
    );
    await page.keyboard.press('Escape');
    await expect(help).toBeHidden();
  });
});

test.describe('operations: notifications', () => {
  test.use({ storageState: storageStateFor('ops') });

  test('System health problems show as one row and on the sidebar; support chats do not', async ({
    page,
  }) => {
    const ticket = await openTicketForNewCustomer('ops-bell');
    const run = await failedJobRun('bell');
    try {
      await page.goto('/overview');
      await expect(page.getByTestId('nav-count-system_health')).toBeVisible();
      await page.getByTestId('notifications-open').click();
      const panel = page.getByRole('dialog', { name: 'Notifications' });
      await panel.getByRole('button', { name: 'All', exact: true }).click();
      const health = panel.getByRole('link', { name: /System health/ });
      await expect(health).toBeVisible();
      await expect(panel.getByRole('link', { name: new RegExp(ticket.ticketNumber) })).toHaveCount(
        0,
      );
      await health.click();
      await expect(page).toHaveURL(/\/system-health$/);
    } finally {
      await clearJobRun(run);
      await closeTicket(ticket.id);
    }
  });
});

test.describe('viewer: notifications', () => {
  test.use({ storageState: storageStateFor('viewer') });

  test('has nothing to act on and no counts', async ({ page }) => {
    await page.goto('/farmers');
    await expect(page.getByTestId('notifications-dot')).toHaveCount(0);
    await page.getByTestId('notifications-open').click();
    const panel = page.getByRole('dialog', { name: 'Notifications' });
    await expect(panel.getByTestId('notifications-list')).toContainText(
      'Nothing needs your attention.',
    );
    await expect(page.locator('[data-testid^="nav-count-"]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
  });
});
