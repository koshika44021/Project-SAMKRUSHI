import type { CatalogProduct, CatalogSku, NutrientsPer100g } from '@samkrushi/shared';
import { fireEvent, render, screen } from '@testing-library/react-native';
import {
  AllNutrients,
  CardNutrition,
  KeyNutrientTags,
  NutritionNote,
  skuNutrition,
} from './nutrition';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
// blocks.tsx pulls in navigation, the cart store and images; these components use none of them.
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/store/cart-store', () => ({ useCartStore: jest.fn() }));
jest.mock('@/lib/images', () => ({ isPhoto: () => false, productImageUrl: () => null }));

// IFCT 2017 F002 (carrot, orange) as the catalog returns it, per 100 g.
const CARROT: NutrientsPer100g = {
  energyKcal: '33.2',
  proteinG: '0.95',
  fatG: '0.47',
  carbohydrateG: '5.55',
  fibreG: '4.18',
  calciumMg: '35.09',
  ironMg: '0.6',
  magnesiumMg: '16.73',
  potassiumMg: '273',
  vitaminCMg: '6.22',
  folateUg: '24',
  betaCaroteneUg: '5423',
  vitaminB12Ug: null,
};

const sku = (over: Partial<CatalogSku>): CatalogSku => ({
  skuId: '00000000-0000-4000-8000-0000000000b1',
  skuCode: 'DEV-CARROT-1',
  label: '500 g',
  packQuantity: '0.5',
  baseUnit: 'kg',
  saleUnit: 'pack',
  pricePaise: 3000,
  minOrderPacks: 1,
  orderStepPacks: 1,
  maxOrderable: 5,
  availabilityStatus: 'available',
  netGrams: '500',
  netGramsApprox: false,
  ...over,
});

const product = (nutrition: CatalogProduct['nutrition']): CatalogProduct => ({
  productId: '00000000-0000-4000-8000-0000000000a1',
  productCode: 'DEV-CARROT',
  slug: 'dev-carrot',
  name: 'Carrot (DEV)',
  localName: null,
  description: null,
  category: { code: 'dev-roots', name: 'Roots', groupCode: 'vegetables' },
  baseUnit: 'kg',
  availabilityStatus: 'available',
  images: [],
  skus: [sku({})],
  nutrition,
});

const APPROVED = {
  source: 'ifct_2017' as const,
  ifctCode: 'F002',
  ifctName: 'Carrot, orange',
  dataVersion: 'IFCT 2017',
  per100g: CARROT,
};

describe('nutrient values in the app (ADR-0020 §6)', () => {
  it('scales the key values to the size and lists the highlights', async () => {
    const values = skuNutrition(product(APPROVED), sku({}));
    expect(values).not.toBeNull();
    if (!values) return;
    await render(<KeyNutrientTags amounts={values.amounts} />);
    // 500 g = five times the 100 g values.
    expect(screen.getByText(/^166/)).toBeTruthy();
    expect(screen.getByText(/^4\.8 g/)).toBeTruthy();
    expect(screen.getByText(/^27\.8 g/)).toBeTruthy();
    expect(screen.getByText(/^20\.9 g/)).toBeTruthy();
    // No "Low in" highlights (decision 98), although carrots are low in fat and calories.
    expect(values.highlights.map((h) => h.text)).toEqual(['High in vitamin A']);
  });

  it('shows nothing without approved values or without a size weight', () => {
    expect(skuNutrition(product(null), sku({}))).toBeNull();
    expect(
      skuNutrition(
        product(APPROVED),
        sku({ netGrams: null, netGramsApprox: true, label: '1 bunch' }),
      ),
    ).toBeNull();
  });

  it('opens all 13 values, with "—" for what IFCT does not report', async () => {
    const values = skuNutrition(product(APPROVED), sku({}));
    if (!values) throw new Error('no values');
    await render(
      <AllNutrients amounts={values.amounts} highlights={values.highlights} sizeLabel="500 g" />,
    );
    expect(screen.getByText('All nutrients · 500 g')).toBeTruthy();
    expect(screen.queryByTestId('all-nutrients-grid')).toBeNull();
    await fireEvent.press(screen.getByTestId('all-nutrients'));
    expect(screen.getByTestId('all-nutrients-grid')).toBeTruthy();
    expect(screen.getByText('Vitamin B12')).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.getByText('27,115 µg')).toBeTruthy();
  });

  it('cites IFCT for the size, and opens "About these values"', async () => {
    const onAbout = jest.fn();
    await render(<NutritionNote nutrition={APPROVED} sizeLabel="500 g" onAbout={onAbout} />);
    expect(
      screen.getByText(
        /IFCT 2017 \(ICMR–NIN\), per 100 g of the raw edible part, shown for 500 g\./,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/A guide only, not medical advice\./)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('about-values'));
    expect(onAbout).toHaveBeenCalled();
  });

  it('puts two lines of values and short highlights on product cards', async () => {
    await render(<CardNutrition product={product(APPROVED)} sku={sku({})} />);
    expect(screen.getByTestId('card-nutrition-DEV-CARROT')).toBeTruthy();
    expect(screen.getByText('Vit A')).toBeTruthy();
    expect(screen.queryByText('High in vitamin A')).toBeNull();
  });
});
