import { DEFAULT_DAY_PACK, type PaymentMethod } from '@samkrushi/shared';
import { useMemo } from 'react';
import { useCartStore } from '@/store/cart-store';
import { useSession } from './auth';
import { type CheckoutInput, useCheckoutQuote } from './checkout';
import { useAddresses } from './queries';
import { useDelivery } from './use-delivery';

/**
 * Everything the cart review and payment screens share: the cart lines, the
 * delivery address (default first) and slot, and the server quote for them.
 * The quote exists only for a signed-in customer with an address and a slot.
 * Until the cart keeps one list per pack (M2-5 step 5.4), the whole cart is
 * ordered as the default pack.
 */
export function useCheckout(paymentMethod: PaymentMethod = 'online') {
  const delivery = useDelivery();
  const { session } = useSession();
  const lines = useCartStore((s) => s.cart.lines);
  const addresses = useAddresses(Boolean(session));
  const address = addresses.data?.find((a) => a.isDefault) ?? addresses.data?.[0] ?? null;
  const slotId = delivery.slot?.id ?? null;

  const input = useMemo<CheckoutInput | null>(
    () =>
      session && address && slotId && lines.length
        ? {
            packs: [
              {
                packType: DEFAULT_DAY_PACK,
                lines: lines.map((l) => ({ skuId: l.skuId, quantity: l.quantity })),
              },
            ],
            addressId: address.id,
            slotId,
            paymentMethod,
          }
        : null,
    [session, address, slotId, lines, paymentMethod],
  );
  const quote = useCheckoutQuote(input);
  return { delivery, session, lines, addresses, address, input, quote };
}
