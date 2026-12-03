import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { z } from 'zod';
import { create } from 'zustand';

/**
 * Pending checkout record (master §13.3, ANDROID §4.14). Persisted BEFORE
 * create-order so that a crash, process death or browser hand-off never
 * leads to a second order: a retry reuses the same idempotency key, and the
 * server returns the same order. Holds no payment data and no secrets.
 * Cleared when the order reaches a terminal state.
 */
export const CHECKOUT_STORAGE_KEY = 'samkrushi.pending-checkout.v1';

const pendingSchema = z.object({
  idempotencyKey: z.string().min(16),
  quoteReference: z.string(),
  createdAt: z.string(),
  orderId: z.string().optional(),
  orderNumber: z.string().optional(),
  sessionExpiresAt: z.string().nullable().optional(),
  /** Display only (first product images of the order). */
  imageUrls: z.array(z.string()).max(4).optional(),
});
export type PendingCheckout = z.infer<typeof pendingSchema>;

interface CheckoutState {
  pending: PendingCheckout | null;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  /**
   * The key for the next create-order call. Reuses the stored key while no
   * order is known (a retry must not create a second order); a new checkout
   * after an order exists gets a new key.
   */
  begin: (quoteReference: string, imageUrls: string[]) => PendingCheckout;
  attachOrder: (order: {
    orderId: string;
    orderNumber: string;
    sessionExpiresAt: string | null;
  }) => void;
  /** After the server says the request differs from the order that key created. */
  rotateKey: () => PendingCheckout | null;
  clear: () => void;
}

export const useCheckoutStore = create<CheckoutState>((set, get) => {
  const persist = (pending: PendingCheckout | null) => {
    set({ pending });
    void (pending
      ? AsyncStorage.setItem(CHECKOUT_STORAGE_KEY, JSON.stringify(pending))
      : AsyncStorage.removeItem(CHECKOUT_STORAGE_KEY));
  };
  return {
    pending: null,
    hydrated: false,
    hydrate: async () => {
      if (get().hydrated) return;
      const raw = await AsyncStorage.getItem(CHECKOUT_STORAGE_KEY).catch(() => null);
      let pending: PendingCheckout | null = null;
      try {
        const parsed = pendingSchema.safeParse(raw ? JSON.parse(raw) : null);
        pending = parsed.success ? parsed.data : null;
      } catch {
        pending = null;
      }
      set({ pending, hydrated: true });
    },
    begin: (quoteReference, imageUrls) => {
      const current = get().pending;
      const next: PendingCheckout =
        current && !current.orderId
          ? { ...current, quoteReference, imageUrls: imageUrls.slice(0, 4) }
          : {
              idempotencyKey: randomUUID(),
              quoteReference,
              createdAt: new Date().toISOString(),
              imageUrls: imageUrls.slice(0, 4),
            };
      persist(next);
      return next;
    },
    attachOrder: ({ orderId, orderNumber, sessionExpiresAt }) => {
      const current = get().pending;
      if (!current) return;
      persist({ ...current, orderId, orderNumber, sessionExpiresAt });
    },
    rotateKey: () => {
      const current = get().pending;
      if (!current) return null;
      const next = {
        ...current,
        idempotencyKey: randomUUID(),
        createdAt: new Date().toISOString(),
      };
      persist(next);
      return next;
    },
    clear: () => persist(null),
  };
});
