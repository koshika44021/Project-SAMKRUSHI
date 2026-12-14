import { expect, test } from '@playwright/test';
import { storageStateFor } from './fixtures';
import { NUTRITION_FOOD, NUTRITION_PRODUCT, resetNutritionFixture } from './nutrition-fixture';

// M2-4 step 4.4 (ADR-0020 §7, designs 13–14): the Nutrition view of Products & availability.

test.describe('operations: nutrition', () => {
  test.use({ storageState: storageStateFor('ops') });

  test('matches a product to an IFCT food, weighs its bunch and approves the values', async ({
    page,
  }) => {
    await resetNutritionFixture();
    await page.goto('/availability');
    await page
      .getByRole('navigation', { name: 'Products & availability views' })
      .getByRole('link', { name: 'Nutrition' })
      .click();
    await expect(page).toHaveURL(/\/availability\/nutrition$/);
    await expect(page.getByTestId('nutrition-not-matched')).toBeVisible();
    await expect(page.getByTestId('ifct-loaded')).toContainText('IFCT 2017 · loaded');

    await page.getByLabel('Search products or IFCT foods').fill(NUTRITION_PRODUCT.code);
    await page.getByRole('button', { name: 'Apply' }).click();
    const row = page.getByTestId(`nutrition-row-${NUTRITION_PRODUCT.code}`);
    await expect(row).toContainText('Not matched');
    await expect(row).toContainText('1 bunch · no weight yet');

    await row.getByRole('button', { name: `Edit nutrition for ${NUTRITION_PRODUCT.name}` }).click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toContainText('No values yet');
    await drawer.getByRole('textbox', { name: /IFCT food/ }).fill(NUTRITION_FOOD.name);
    await drawer.getByRole('radio', { name: new RegExp(NUTRITION_FOOD.name) }).click();
    // IFCT stores kJ; the app shows kcal (kJ ÷ 4.184). IFCT values stay exact for checking.
    await expect(drawer.getByRole('cell', { name: '418.4 kJ' })).toBeVisible();
    await expect(drawer.getByRole('cell', { name: '100 kcal' })).toBeVisible();
    await expect(drawer.getByRole('cell', { name: '2.95 mg' })).toBeVisible();
    await expect(drawer.getByText('High in fibre')).toBeVisible();
    await expect(drawer.getByText('DEV rule (ADR-0020)')).toBeVisible();

    await drawer.getByLabel(/Weight of .1 bunch./).fill('250');
    await drawer.getByRole('button', { name: 'Approve values' }).click();
    await expect(drawer.getByRole('alert')).toContainText('Give a reason');
    await drawer.getByLabel('Reason').fill('E2E checked against the IFCT 2017 PDF');
    await drawer.getByRole('button', { name: 'Approve values' }).click();
    await expect(drawer).toBeHidden();
    await expect(row).toContainText('Approved');
    await expect(row).toContainText(NUTRITION_FOOD.name);
    await expect(row).toContainText('1 bunch ≈ 250 g');
    await expect(row).toContainText('Fibre');
  });
});

test.describe('viewer: nutrition', () => {
  test.use({ storageState: storageStateFor('viewer') });

  test('reads the values but has nothing to edit', async ({ page }) => {
    await page.goto('/availability/nutrition');
    await expect(page.getByRole('heading', { name: 'Products & availability' })).toBeVisible();
    await expect(page.getByTestId('nutrition-approved')).toBeVisible();
    await expect(page.getByRole('button', { name: /Edit nutrition for/ })).toHaveCount(0);
  });
});
