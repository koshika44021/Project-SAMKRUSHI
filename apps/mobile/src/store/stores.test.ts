import AsyncStorage from '@react-native-async-storage/async-storage';
import { type CatalogSku, emptyPackCart, packLines } from '@samkrushi/shared';
import { CART_STORAGE_KEY, selectCartCount, selectSelectedLines, useCartStore } from './cart-store';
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
const item = {
  sku,
  productId: '00000000-0000-4000-8000-0000000000a1',
  productName: 'DEV Product',
  imageUrl: null,
};
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => useCartStore.setState({ cart: emptyPackCart(), hydrated: true }));

describe('cart store', () => {
  it('persists the cart and restores it after a restart', async () => {
    useCartStore.getState().add({ ...item, quantity: 3 });
    expect(selectCartCount(useCartStore.getState())).toBe(3);
    await flush();
    const stored = await AsyncStorage.getItem(CART_STORAGE_KEY);
    expect(JSON.parse(stored ?? '{}').packs[0].lines).toHaveLength(1);

    useCartStore.setState({ cart: emptyPackCart(), hydrated: false });
    await useCartStore.getState().hydrate();
    expect(packLines(useCartStore.getState().cart, 'three_day')[0]?.quantity).toBe(3);
  });

  it('restores an empty cart from corrupted storage', async () => {
    await AsyncStorage.setItem(CART_STORAGE_KEY, '{broken');
    useCartStore.setState({ hydrated: false });
    await useCartStore.getState().hydrate();
    expect(useCartStore.getState().cart.packs).toEqual([]);
  });

  it('moves a cart stored before packs into the default pack', async () => {
    await AsyncStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        lines: [
          {
            skuId: sku.skuId,
            productId: item.productId,
            quantity: 2,
            snapshot: {
              productName: item.productName,
              skuLabel: sku.label,
              packQuantity: sku.packQuantity,
              baseUnit: sku.baseUnit,
              pricePaise: sku.pricePaise,
              imageUrl: null,
            },
            addedAt: '2026-12-15T06:00:00.000Z',
          },
        ],
      }),
    );
    useCartStore.setState({ hydrated: false });
    await useCartStore.getState().hydrate();
    const { cart } = useCartStore.getState();
    expect(cart.selected).toBe('three_day');
    expect(cart.packs).toMatchObject([{ packType: 'three_day', ticked: true }]);
    expect(packLines(cart, 'three_day')[0]?.quantity).toBe(2);
  });

  it('adds to the selected pack and keeps the packs that were not ordered', () => {
    const store = useCartStore.getState();
    store.select('five_day');
    store.add({ ...item, quantity: 1 });
    store.select('three_day');
    store.add({ ...item, quantity: 2 });
    expect(selectSelectedLines(useCartStore.getState())[0]?.quantity).toBe(2);
    expect(selectCartCount(useCartStore.getState())).toBe(3);
    // A size's maximum per order counts the other packs (decision 101): 4 - 1.
    store.add({ ...item, quantity: 5 });
    expect(selectSelectedLines(useCartStore.getState())[0]?.quantity).toBe(3);

    useCartStore.getState().tick('five_day', false);
    useCartStore.getState().clearPacks(['three_day']);
    expect(useCartStore.getState().cart.packs).toMatchObject([
      { packType: 'five_day', ticked: false },
    ]);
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
    useCartStore.getState().add({ ...item, quantity: 2 });
    useCartStore.getState().acceptPrice({ ...sku, pricePaise: 2600 });
    const line = selectSelectedLines(useCartStore.getState())[0];
    expect(line?.snapshot.pricePaise).toBe(2600);
    expect(line?.quantity).toBe(2);
  });
});
