import AsyncStorage from '@react-native-async-storage/async-storage';
import { dateTimeIst } from '@/lib/format';
import { CHECKOUT_STORAGE_KEY, useCheckoutStore } from './checkout-store';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
let counter = 0;
jest.mock('expo-crypto', () => ({
  randomUUID: () => `00000000-0000-4000-8000-${String((counter += 1)).padStart(12, '0')}`,
}));

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('pending checkout record (master §13.3)', () => {
  beforeEach(() => useCheckoutStore.getState().clear());

  it('reuses the idempotency key until an order is known', () => {
    const first = useCheckoutStore.getState().begin('quote-1', []);
    // Retry after a network error or process death, even with a refreshed quote.
    const retry = useCheckoutStore.getState().begin('quote-2', []);
    expect(retry.idempotencyKey).toBe(first.idempotencyKey);
    expect(retry.quoteReference).toBe('quote-2');
  });

  it('starts a new key for a new checkout once an order exists', () => {
    const first = useCheckoutStore.getState().begin('quote-1', []);
    useCheckoutStore
      .getState()
      .attachOrder({ orderId: 'order-1', orderNumber: 'SAM-ORD-000001', sessionExpiresAt: null });
    const next = useCheckoutStore.getState().begin('quote-3', []);
    expect(next.idempotencyKey).not.toBe(first.idempotencyKey);
    expect(next.orderId).toBeUndefined();
  });

  it('persists without payment data and restores after a restart', async () => {
    useCheckoutStore.getState().begin('quote-1', ['https://img.invalid/a.png']);
    useCheckoutStore.getState().attachOrder({
      orderId: 'order-9',
      orderNumber: 'SAM-ORD-000009',
      sessionExpiresAt: '2026-12-03T10:00:00Z',
    });
    await flush();
    const raw = (await AsyncStorage.getItem(CHECKOUT_STORAGE_KEY)) ?? '';
    expect(Object.keys(JSON.parse(raw) as object).sort()).toEqual([
      'createdAt',
      'idempotencyKey',
      'imageUrls',
      'orderId',
      'orderNumber',
      'quoteReference',
      'sessionExpiresAt',
    ]);
    useCheckoutStore.setState({ pending: null, hydrated: false });
    await useCheckoutStore.getState().hydrate();
    expect(useCheckoutStore.getState().pending?.orderId).toBe('order-9');
  });

  it('clears on a terminal state', async () => {
    useCheckoutStore.getState().begin('quote-1', []);
    useCheckoutStore.getState().clear();
    await flush();
    expect(await AsyncStorage.getItem(CHECKOUT_STORAGE_KEY)).toBeNull();
  });
});

describe('dateTimeIst', () => {
  it('formats in Asia/Kolkata', () => {
    expect(dateTimeIst('2026-12-01T14:12:00Z')).toBe('1 Dec, 7:42 PM');
    expect(dateTimeIst('2026-12-01T18:30:00Z')).toBe('2 Dec, 12:00 AM');
  });
});
