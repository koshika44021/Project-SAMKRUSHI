import { checkoutPacks, type PaymentMethod } from '@samkrushi/shared';
import { useMemo } from 'react';
import { useCartStore } from '@/store/cart-store';
import { useSession } from './auth';
import { type CheckoutInput, useCheckoutQuote } from './checkout';
import { useAddresses } from './queries';
import { useDelivery } from './use-delivery';

/**
 * Everything My packs and the payment screen share: the cart, the delivery
 * address (default first) and slot, and the server quote for the ticked packs
 * (ADR-0021 §4: one order, one slot and one fee for all of them). The quote
 * exists only for a signed-in customer with an address and a slot.
 */
export function useCheckout(paymentMethod: PaymentMethod = 'online') {
  const delivery = useDelivery();
  const { session } = useSession();
  const cart = useCartStore((s) => s.cart);
  const packs = useMemo(() => checkoutPacks(cart), [cart]);
  const addresses = useAddresses(Boolean(session));
  const address = addresses.data?.find((a) => a.isDefault) ?? addresses.data?.[0] ?? null;
  const slotId = delivery.slot?.id ?? null;

  const input = useMemo<CheckoutInput | null>(
    () =>
      session && address && slotId && packs.length
        ? { packs, addressId: address.id, slotId, paymentMethod }
        : null,
    [session, address, slotId, packs, paymentMethod],
  );
  const quote = useCheckoutQuote(input);
  return { delivery, session, cart, packs, addresses, address, input, quote };
}
