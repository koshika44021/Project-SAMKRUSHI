import type { CatalogProduct } from '@samkrushi/shared';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useCartStore } from '@/store/cart-store';
import { ProductCard } from './product-card';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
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

beforeEach(() => useCartStore.setState({ cart: { version: 1, lines: [] }, hydrated: true }));

describe('ProductCard', () => {
  it('shows pack, price and name, and turns ADD into a stepper capped at maxOrderable', async () => {
    await render(<ProductCard product={product(2, 'available')} deliveryText="Tomorrow, 6 AM" />);
    expect(screen.getByText('500 g')).toBeTruthy();
    expect(screen.getByText('₹24')).toBeTruthy();
    expect(screen.getByText('Tomato (DEV)')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('add-DEV-TOMATO-1'));
    expect(screen.getByTestId('qty-DEV-TOMATO-1')).toHaveTextContent('1');
    await fireEvent.press(screen.getByLabelText('Add one more Tomato (DEV)'));
    expect(screen.getByTestId('qty-DEV-TOMATO-1')).toHaveTextContent('2');
    // At maxOrderable the + control is disabled.
    await fireEvent.press(screen.getByLabelText('Add one more Tomato (DEV)'));
    expect(useCartStore.getState().cart.lines[0]?.quantity).toBe(2);
    await fireEvent.press(screen.getByLabelText('Remove one Tomato (DEV)'));
    await fireEvent.press(screen.getByLabelText('Remove one Tomato (DEV)'));
    expect(useCartStore.getState().cart.lines).toHaveLength(0);
  });

  it('shows "Only N left" for limited stock', async () => {
    await render(<ProductCard product={product(3, 'limited')} />);
    expect(screen.getByText('Only 3 left')).toBeTruthy();
  });

  it('never lets an out-of-stock pack be added', async () => {
    await render(<ProductCard product={product(0, 'unavailable')} />);
    await fireEvent.press(screen.getByTestId('add-DEV-TOMATO-1'));
    expect(useCartStore.getState().cart.lines).toHaveLength(0);
    expect(screen.getByText('SOLD OUT')).toBeTruthy();
  });
});
