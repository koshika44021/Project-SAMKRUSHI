import { type CatalogProduct, emptyPackCart } from '@samkrushi/shared';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { selectSelectedLines, useCartStore } from '@/store/cart-store';
import { ProductCard } from './product-card';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('@/lib/env', () => ({
  publicEnv: () => ({
    supabaseUrl: 'http://10.0.2.2:54321',
    supabasePublishableKey: 'sb_publishable_test_key_123',
  }),
}));

const product = (
  maxOrderable: number,
  status: 'available' | 'limited' | 'unavailable',
): CatalogProduct => ({
  productId: '00000000-0000-4000-8000-0000000000a1',
  productCode: 'DEV-TOMATO',
  slug: 'dev-tomato',
  name: 'Tomato (DEV)',
  localName: null,
  description: null,
  category: { code: 'dev-fresh-veg', name: 'Fresh vegetables', groupCode: 'vegetables' },
  baseUnit: 'kg',
  availabilityStatus: status,
  images: [],
  skus: [
    {
      skuId: '00000000-0000-4000-8000-0000000000b1',
      skuCode: 'DEV-TOMATO-1',
      label: '500 g',
      packQuantity: '0.5',
      baseUnit: 'kg',
      saleUnit: 'pack',
      pricePaise: 2400,
      minOrderPacks: 1,
      orderStepPacks: 1,
      maxOrderable,
      availabilityStatus: status,
      netGrams: '500',
      netGramsApprox: false,
    },
  ],
  nutrition: null,
});

beforeEach(() => useCartStore.setState({ cart: emptyPackCart(), hydrated: true }));
const selectedLines = () => selectSelectedLines(useCartStore.getState());

describe('ProductCard', () => {
  it('shows pack, price and name, and turns ADD into a stepper capped at maxOrderable', async () => {
    await render(<ProductCard product={product(2, 'available')} />);
    expect(screen.getByText('500 g')).toBeTruthy();
    expect(screen.getByText('₹24')).toBeTruthy();
    expect(screen.getByText('Tomato (DEV)')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('add-DEV-TOMATO-1'));
    expect(screen.getByTestId('qty-DEV-TOMATO-1')).toHaveTextContent('1');
    await fireEvent.press(screen.getByLabelText('Add one more Tomato (DEV)'));
    expect(screen.getByTestId('qty-DEV-TOMATO-1')).toHaveTextContent('2');
    // At maxOrderable the + control is disabled.
    await fireEvent.press(screen.getByLabelText('Add one more Tomato (DEV)'));
    expect(selectedLines()[0]?.quantity).toBe(2);
    await fireEvent.press(screen.getByLabelText('Remove one Tomato (DEV)'));
    await fireEvent.press(screen.getByLabelText('Remove one Tomato (DEV)'));
    expect(useCartStore.getState().cart.packs).toHaveLength(0);
  });

  it('adds to the selected pack and counts the other packs against the maximum', async () => {
    await render(<ProductCard product={product(3, 'available')} />);
    await fireEvent.press(screen.getByTestId('add-DEV-TOMATO-1'));
    await fireEvent.press(screen.getByLabelText('Add one more Tomato (DEV)'));
    await act(() => useCartStore.getState().select('five_day'));
    // The five-day pack has none of it yet, so the card shows ADD again.
    await fireEvent.press(await screen.findByTestId('add-DEV-TOMATO-1'));
    expect(screen.getByTestId('qty-DEV-TOMATO-1')).toHaveTextContent('1');
    // 2 in the 3-day pack + 1 here = the maximum of 3 (decision 101).
    expect(screen.getByLabelText('Add one more Tomato (DEV)')).toBeDisabled();
    expect(useCartStore.getState().cart.packs.map((p) => p.packType)).toEqual([
      'three_day',
      'five_day',
    ]);
  });

  it('picks another size from the size dropdown (decision 85) and adds that size', async () => {
    const base = product(5, 'available');
    const small = base.skus[0];
    if (!small) throw new Error('fixture');
    const twoSizes: CatalogProduct = {
      ...base,
      skus: [
        small,
        {
          ...small,
          skuId: '00000000-0000-4000-8000-0000000000b2',
          skuCode: 'DEV-TOMATO-2',
          label: '1 kg',
          packQuantity: '1',
          pricePaise: 4400,
          netGrams: '1000',
        },
      ],
    };
    await render(<ProductCard product={twoSizes} />);
    await fireEvent.press(screen.getByTestId('size-DEV-TOMATO'));
    expect(screen.getByText('Choose a size')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('card-size-DEV-TOMATO-2'));
    expect(screen.getByText('₹44')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('add-DEV-TOMATO-2'));
    expect(selectedLines().map((l) => [l.snapshot.skuLabel, l.quantity])).toEqual([['1 kg', 1]]);
  });

  it('shows "Only N left" for limited stock', async () => {
    await render(<ProductCard product={product(3, 'limited')} />);
    expect(screen.getByText('Only 3 left')).toBeTruthy();
  });

  it('never lets an out-of-stock pack be added', async () => {
    await render(<ProductCard product={product(0, 'unavailable')} />);
    await fireEvent.press(screen.getByTestId('add-DEV-TOMATO-1'));
    expect(useCartStore.getState().cart.packs).toHaveLength(0);
    expect(screen.getByText('SOLD OUT')).toBeTruthy();
  });
});
