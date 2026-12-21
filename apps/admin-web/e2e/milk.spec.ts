import { expect, test } from '@playwright/test';
import { bookMilk, type PlacedMilkBooking, waitForMilkBooking } from './checkout-fixture';
import { runId, storageStateFor, TINY_PNG } from './fixtures';
import { milkProductByName, retireMilkProduct } from './milk-fixture';

// M2-6 step 6.2 (ADR-0022 §2; design m2-admin 12): Milk › Products & limits. Operations add a
// milk product with a 1 L bottle and a 500 ml bottle, then change the 1 L price, daily limit,
// listing and photo, each with a reason. Milk stays out of Products & availability. The viewer
// reads the sizes; finance doesn't open Milk. The run's product is retired afterwards.
test.describe.configure({ mode: 'serial' });

const PRODUCT = `E2E Milk ${runId} (DEV)`;

test.afterAll(async () => {
  await retireMilkProduct(PRODUCT);
});

test.describe('operations: milk products and limits', () => {
  test.use({ storageState: storageStateFor('ops') });

  test('adds a milk product and a second bottle size, each with a reason', async ({ page }) => {
    await page.goto('/overview');
    await page.getByRole('link', { name: 'Milk', exact: true }).click();
    await expect(page).toHaveURL(/\/milk\/products$/);
    await expect(page.getByTestId('tab-milk-products')).toBeVisible();

    await page.getByTestId('milk-size-add').click();
    const drawer = page.getByRole('dialog');
    await drawer
      .getByRole('combobox', { name: /Product/ })
      .selectOption({ label: 'New milk product…' });
    await drawer.getByLabel('Product name').fill(PRODUCT);
    await drawer.getByLabel('Bottle size (ml)').fill('400');
    await drawer.getByLabel('Price per bottle (₹)').fill('64');
    await drawer.getByLabel('Daily limit (bottles)').fill('300');
    await drawer.getByLabel('Reason').fill(`E2E new milk ${runId}`);
    await drawer.getByRole('button', { name: 'Add bottle size' }).click();
    await expect(drawer.getByText('Bottles are 500 ml to 2 L (decision 72)')).toBeVisible();
    await drawer.getByLabel('Bottle size (ml)').fill('1000');
    await expect(drawer.getByText('1 L bottle', { exact: true })).toBeVisible();
    await drawer.getByRole('button', { name: 'Add bottle size' }).click();
    await expect(drawer).toBeHidden();

    const sizes = page.getByTestId('milk-sizes');
    const litre = sizes.locator('tr', { hasText: `${PRODUCT} · 1 L` });
    await expect(litre).toContainText('₹64.00');
    await expect(litre.getByTestId('milk-limit')).toHaveText('300');
    await expect(litre).toContainText('Listed');

    // A second size of the same product; the same volume twice is refused.
    await page.getByTestId('milk-size-add').click();
    await drawer.getByRole('combobox', { name: /Product/ }).selectOption({ label: PRODUCT });
    await drawer.getByLabel('Bottle size (ml)').fill('1000');
    await drawer.getByLabel('Price per bottle (₹)').fill('34');
    await drawer.getByLabel('Daily limit (bottles)').fill('150');
    await drawer.getByLabel('Reason').fill(`E2E half litre ${runId}`);
    await drawer.getByRole('button', { name: 'Add bottle size' }).click();
    await expect(drawer.getByText('This product already has a 1 L bottle')).toBeVisible();
    await drawer.getByLabel('Bottle size (ml)').fill('500');
    await drawer.getByRole('button', { name: 'Add bottle size' }).click();
    await expect(drawer).toBeHidden();
    await expect(sizes.locator('tr', { hasText: `${PRODUCT} · 500 ml` })).toContainText('₹34.00');

    const stored = await milkProductByName(PRODUCT);
    expect(stored?.kind).toBe('milk');
    expect(stored?.skus.map((s) => s.label).sort()).toEqual(['1 L', '500 ml']);
  });

  test('changes the price, daily limit, listing and photo of a size', async ({ page }) => {
    await page.goto('/milk/products');
    const litre = page.getByTestId('milk-sizes').locator('tr', { hasText: `${PRODUCT} · 1 L` });
    await litre.getByRole('button', { name: `Edit ${PRODUCT} · 1 L` }).click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toContainText(`Edit · ${PRODUCT} · 1 L`);
    await expect(drawer.getByLabel('Bottle size')).toHaveValue('1 L');
    await expect(drawer.getByLabel('Price per bottle (₹)')).toHaveValue('64.00');
    await drawer.getByLabel('Price per bottle (₹)').fill('66');
    await drawer.getByLabel('Daily limit (bottles)').fill('250');
    await drawer.getByTestId('milk-listed').click();
    await expect(drawer.getByTestId('milk-listed')).toHaveAttribute('aria-checked', 'false');
    await drawer
      .locator('input[type="file"]')
      .setInputFiles({ name: 'milk.png', mimeType: 'image/png', buffer: TINY_PNG });
    await expect(drawer).toContainText('New photo: milk.png');
    await drawer.getByRole('button', { name: 'Save changes' }).click();
    await expect(drawer.getByText('Give a reason (at least 3 characters)')).toBeVisible();
    await drawer.getByLabel('Reason').fill(`E2E dairy price ${runId}`);
    await drawer.getByRole('button', { name: 'Save changes' }).click();
    await expect(drawer).toBeHidden();

    await expect(litre).toContainText('₹66.00');
    await expect(litre.getByTestId('milk-limit')).toHaveText('250');
    await expect(litre).toContainText('Hidden');
    const stored = await milkProductByName(PRODUCT);
    expect(stored?.images[0]?.storage_key).toMatch(new RegExp(`^products/${stored?.id}/`));
    const size = stored?.skus.find((s) => s.label === '1 L');
    expect(size?.price_paise).toBe(6600);
    expect(size?.is_active).toBe(false);
  });

  test('keeps milk out of Products & availability and finds it in search', async ({ page }) => {
    await page.goto('/availability');
    await expect(page.getByRole('heading', { name: 'Products & availability' })).toBeVisible();
    await expect(page.getByText(PRODUCT)).toHaveCount(0);

    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog', { name: 'Search' });
    await dialog.getByRole('textbox', { name: 'Search' }).fill(`E2E Milk ${runId}`);
    const result = dialog.getByRole('link', { name: new RegExp(`E2E Milk ${runId}`) });
    await expect(result).toBeVisible();
    await result.click();
    await expect(page).toHaveURL(/\/milk\/products$/);
  });
});

test.describe('viewer: milk', () => {
  test.use({ storageState: storageStateFor('viewer') });

  test('reads the sizes but cannot change them', async ({ page }) => {
    await page.goto('/milk');
    await expect(page).toHaveURL(/\/milk\/products$/);
    await expect(page.getByTestId('milk-sizes')).toContainText(`${PRODUCT} · 500 ml`);
    await expect(page.getByTestId('milk-size-edit')).toHaveCount(0);
    await expect(page.getByTestId('milk-size-add')).toHaveCount(0);
  });
});

test.describe('finance: milk', () => {
  test.use({ storageState: storageStateFor('finance') });

  test('does not open Milk', async ({ page }) => {
    await page.goto('/overview');
    await expect(page.getByRole('link', { name: 'Milk', exact: true })).toHaveCount(0);
    await page.goto('/milk/products');
    await expect(page).toHaveURL(/forbidden/);
  });
});

// M2-6 step 6.3 (ADR-0022 §4): a milk booking's online part on the hosted payment page, and on
// Payments & refunds for finance.
let paid: PlacedMilkBooking | null = null;

test.describe('hosted payment page: milk (public)', () => {
  test('shows the booking and pays it with the DEV simulator', async ({ page }) => {
    const booking = await bookMilk();
    // The URL targets the emulator host (10.0.2.2); the desktop browser uses the same path.
    await page.goto(new URL(booking.paymentUrl).pathname);
    await expect(page.getByTestId('pay-amount')).toHaveText('₹64.00');
    await expect(page.getByText(`Milk booking #${booking.bookingNumber}`)).toBeVisible();
    await expect(page.getByTestId('pay-summary')).toContainText(
      'Fresh cow milk (DEV) · 1 day · 1 bottle',
    );
    await expect(page.getByText('Delivery', { exact: true })).toBeVisible();
    await expect(page.getByTestId('pay-hold')).toContainText(/milk days are held for \d+:\d{2}/);
    await page.getByTestId('sim-pay-success').click();
    expect(await waitForMilkBooking(booking.bookingId, 'confirmed')).toBe('confirmed');
    paid = booking;
  });
});

test.describe('finance: milk payments', () => {
  test.use({ storageState: storageStateFor('finance') });

  test('lists the booking on Payments', async ({ page }) => {
    test.skip(!paid, 'needs the paid booking of the previous test');
    await page.goto('/payments');
    await expect(
      page
        .getByTestId('payments')
        .getByTestId('payable-milk')
        .filter({ hasText: paid?.bookingNumber ?? '' }),
    ).toBeVisible();
  });
});
