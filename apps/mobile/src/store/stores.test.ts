import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CatalogSku } from '@samkrushi/shared';
import { CART_STORAGE_KEY, selectCartCount, useCartStore } from './cart-store';
import { useLocationStore } from './location-store';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const sku: CatalogSku = {
  skuId: '00000000-0000-4000-8000-0000000000b1',
  skuCode: 'DEV-1KG',
  label: '1 kg (DEV)',
  packQuantity: '1',
  baseUnit: 'kg',
  saleUnit: 'pack',
  pricePaise: 2000,
  minOrderPacks: 1,
  orderStepPacks: 1,
  maxOrderable: 4,
  availabilityStatus: 'available',
  netGrams: '1000',
  netGramsApprox: false,
};
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('cart store', () => {
  it('persists the cart and restores it after a restart', async () => {
    useCartStore.getState().add({
      sku,
      productId: '00000000-0000-4000-8000-0000000000a1',
      productName: 'DEV Product',
      imageUrl: null,
      quantity: 3,
    });
    expect(selectCartCount(useCartStore.getState())).toBe(3);
    await flush();
    const stored = await AsyncStorage.getItem(CART_STORAGE_KEY);
    expect(JSON.parse(stored ?? '{}').lines).toHaveLength(1);

    useCartStore.setState({ cart: { version: 1, lines: [] }, hydrated: false });
    await useCartStore.getState().hydrate();
    expect(useCartStore.getState().cart.lines[0]?.quantity).toBe(3);
  });

  it('restores an empty cart from corrupted storage', async () => {
    await AsyncStorage.setItem(CART_STORAGE_KEY, '{broken');
    useCartStore.setState({ hydrated: false });
    await useCartStore.getState().hydrate();
    expect(useCartStore.getState().cart.lines).toEqual([]);
  });
});

describe('location store', () => {
  const zone = { id: '5eed0000-0000-4000-8000-0000000000e1', code: 'DEV-ZONE', name: 'DEV Zone' };

  it('keeps only a serviceable result and picks the first delivery date', () => {
    useLocationStore.getState().applyServiceability({
      pin: '999001',
      result: 'serviceable',
      zone,
      message: null,
      nextDeliveryDates: ['2026-11-28', '2026-11-29'],
    });
    expect(useLocationStore.getState().context).toMatchObject({
      pin: '999001',
      deliveryDate: '2026-11-28',
    });

    useLocationStore.getState().setDeliveryDate('2026-11-29');
    useLocationStore.getState().applyServiceability({
      pin: '999001',
      result: 'serviceable',
      zone,
      message: null,
      nextDeliveryDates: ['2026-11-29', '2026-11-30'],
    });
    expect(useLocationStore.getState().context?.deliveryDate).toBe('2026-11-29');

    useLocationStore.getState().applyServiceability({
      pin: '999009',
      result: 'suspended',
      zone,
      message: 'DEV paused',
      nextDeliveryDates: [],
    });
    expect(useLocationStore.getState().context).toBeNull();
  });
});

describe('cart price acceptance', () => {
  it('updates only the snapshot price of that line', () => {
    useCartStore.setState({ cart: { version: 1, lines: [] }, hydrated: true });
    useCartStore.getState().add({
      sku,
      productId: '00000000-0000-4000-8000-0000000000a1',
      productName: 'DEV Product',
      imageUrl: null,
      quantity: 2,
    });
    useCartStore.getState().acceptPrice({ ...sku, pricePaise: 2600 });
    const line = useCartStore.getState().cart.lines[0];
    expect(line?.snapshot.pricePaise).toBe(2600);
    expect(line?.quantity).toBe(2);
  });
});
