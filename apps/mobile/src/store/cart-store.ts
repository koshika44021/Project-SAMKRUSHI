import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  addToCart,
  type Cart,
  type CatalogSku,
  emptyCart,
  parseStoredCart,
  removeFromCart,
  setLineQuantity,
} from '@samkrushi/shared';
import { create } from 'zustand';

/**
 * Local cart draft (master §13.4). Persisted in app storage (it holds no
 * secrets), survives restarts and sign-in, and is NEVER a reservation or a
 * source of truth: prices and availability are revalidated against the
 * catalog, and the server quote decides totals (Phase 6).
 */
export const CART_STORAGE_KEY = 'samkrushi.cart.v1';

interface CartState {
  cart: Cart;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  add: (input: {
    sku: CatalogSku;
    productId: string;
    productName: string;
    imageUrl: string | null;
    quantity: number;
  }) => void;
  setQuantity: (skuId: string, quantity: number) => void;
  remove: (skuId: string) => void;
  /** Customer accepted the current price shown by the catalog (clears a price-change flag). */
  acceptPrice: (sku: CatalogSku) => void;
  clear: () => void;
}

export const useCartStore = create<CartState>((set, get) => {
  const persist = (cart: Cart) => {
    set({ cart });
    void AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  };
  return {
    cart: emptyCart(),
    hydrated: false,
    hydrate: async () => {
      if (get().hydrated) return;
      const raw = await AsyncStorage.getItem(CART_STORAGE_KEY).catch(() => null);
      set({ cart: parseStoredCart(raw), hydrated: true });
    },
    add: ({ sku, productId, productName, imageUrl, quantity }) =>
      persist(addToCart(get().cart, sku, productId, productName, imageUrl, quantity)),
    setQuantity: (skuId, quantity) => persist(setLineQuantity(get().cart, skuId, quantity)),
    remove: (skuId) => persist(removeFromCart(get().cart, skuId)),
    acceptPrice: (sku) =>
      persist({
        ...get().cart,
        lines: get().cart.lines.map((l) =>
          l.skuId === sku.skuId
            ? { ...l, snapshot: { ...l.snapshot, pricePaise: sku.pricePaise } }
            : l,
        ),
      }),
    clear: () => persist(emptyCart()),
  };
});

/** Total packs in the cart (badge count). */
export const selectCartCount = (state: CartState) =>
  state.cart.lines.reduce((sum, line) => sum + line.quantity, 0);
