import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  addToPack,
  type CartLine,
  type CatalogSku,
  type DayPackCode,
  emptyPackCart,
  type PackCart,
  parseStoredPackCart,
  selectPack,
  setPackLineQuantity,
  setPackTicked,
} from '@samkrushi/shared';
import { create } from 'zustand';

/**
 * Local cart (master §13.4; ADR-0021 §3): one list per pack type, and the pack
 * Home and every ADD button add to. Persisted in app storage (it holds no
 * secrets), survives restarts and sign-in, and is NEVER a reservation or a
 * source of truth: prices and availability are revalidated against the
 * catalog, and the server quote decides totals. A cart stored before packs
 * moves into the default pack.
 */
export const CART_STORAGE_KEY = 'samkrushi.cart.v1';

const NO_LINES: CartLine[] = [];

interface CartState {
  cart: PackCart;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  /** The pack Home and every ADD button add to. */
  select: (packType: DayPackCode) => void;
  add: (input: {
    sku: CatalogSku;
    productId: string;
    productName: string;
    imageUrl: string | null;
    quantity: number;
    /** Defaults to the selected pack. */
    packType?: DayPackCode;
  }) => void;
  setQuantity: (skuId: string, quantity: number, packType?: DayPackCode) => void;
  remove: (skuId: string, packType?: DayPackCode) => void;
  /** "Order now" tick of a pack (decision 66). */
  tick: (packType: DayPackCode, ticked: boolean) => void;
  /** Customer accepted the current price shown by the catalog (clears a price-change flag). */
  acceptPrice: (sku: CatalogSku) => void;
  /** After an order: the ordered packs leave the cart; the others stay (decision 66). */
  clearPacks: (packTypes: readonly DayPackCode[]) => void;
  clear: () => void;
}

export const useCartStore = create<CartState>((set, get) => {
  const persist = (cart: PackCart) => {
    set({ cart });
    void AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  };
  const pack = (packType?: DayPackCode) => packType ?? get().cart.selected;
  return {
    cart: emptyPackCart(),
    hydrated: false,
    hydrate: async () => {
      if (get().hydrated) return;
      const raw = await AsyncStorage.getItem(CART_STORAGE_KEY).catch(() => null);
      set({ cart: parseStoredPackCart(raw), hydrated: true });
    },
    select: (packType) => persist(selectPack(get().cart, packType)),
    add: ({ sku, productId, productName, imageUrl, quantity, packType }) =>
      persist(
        addToPack(get().cart, pack(packType), sku, productId, productName, imageUrl, quantity),
      ),
    setQuantity: (skuId, quantity, packType) =>
      persist(setPackLineQuantity(get().cart, pack(packType), skuId, quantity)),
    remove: (skuId, packType) => persist(setPackLineQuantity(get().cart, pack(packType), skuId, 0)),
    tick: (packType, ticked) => persist(setPackTicked(get().cart, packType, ticked)),
    acceptPrice: (sku) =>
      persist({
        ...get().cart,
        packs: get().cart.packs.map((p) => ({
          ...p,
          lines: p.lines.map((l) =>
            l.skuId === sku.skuId
              ? { ...l, snapshot: { ...l.snapshot, pricePaise: sku.pricePaise } }
              : l,
          ),
        })),
      }),
    clearPacks: (packTypes) =>
      persist({
        ...get().cart,
        packs: get().cart.packs.filter((p) => !packTypes.includes(p.packType)),
      }),
    clear: () => persist(emptyPackCart(get().cart.selected)),
  };
});

/** Lines of the selected pack (a stable empty list when it has none). */
export const selectSelectedLines = (state: CartState): CartLine[] =>
  state.cart.packs.find((p) => p.packType === state.cart.selected)?.lines ?? NO_LINES;

/** Items in all packs (badge count). */
export const selectCartCount = (state: CartState) =>
  state.cart.packs.reduce(
    (sum, p) => sum + p.lines.reduce((count, line) => count + line.quantity, 0),
    0,
  );
