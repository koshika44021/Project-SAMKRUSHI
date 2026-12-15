import {
  type CheckoutQuote,
  checkoutQuoteSchema,
  type CreateOrderData,
  createOrderDataSchema,
  type DayPackCode,
  deliveryOtpDataSchema,
  type ORDER_LIST_GROUPS,
  orderListItemSchema,
  orderStatusDataSchema,
  type PaymentAction,
  type PaymentMethod,
  quoteChangedPayloadSchema,
  resumePaymentDataSchema,
} from '@samkrushi/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { z } from 'zod';
import { ApiClientError, apiGet, apiPost } from '@/lib/api';
import { accessToken, supabase } from '@/lib/supabase';
import { useCheckoutStore } from '@/store/checkout-store';

/**
 * Checkout data (ANDROID §4.13–§4.17, ADR-0014). The app renders server
 * answers only: the quote decides totals, create-order reserves stock and
 * slot, the payment page runs Razorpay, and get-order-status says what
 * happened. A browser return, cancel or dismissal is only a reason to ask.
 */
export interface CheckoutInput {
  /** The packs to order now (ADR-0021 §4): one order, one slot and one fee for all of them. */
  packs: { packType: DayPackCode; lines: { skuId: string; quantity: number }[] }[];
  addressId: string;
  slotId: string;
  paymentMethod: PaymentMethod;
}

export const checkoutKeys = {
  quote: (input: CheckoutInput | null) => ['checkout-quote', input] as const,
  status: (orderId: string) => ['order-status', orderId] as const,
  orders: (group: string) => ['orders', group] as const,
};

/** App return link for the hosted payment page (allow-listed on the server). */
export function paymentReturnUrl(): string {
  const scheme = Constants.expoConfig?.scheme;
  const name = Array.isArray(scheme) ? scheme[0] : scheme;
  return `${name ?? 'samkrushi'}://checkout/return`;
}

export function useCheckoutQuote(input: CheckoutInput | null) {
  return useQuery({
    queryKey: checkoutKeys.quote(input),
    queryFn: async ({ signal }) =>
      apiPost('get-checkout-quote', checkoutQuoteSchema, input, {
        token: await accessToken(),
        signal,
      }),
    enabled: Boolean(input && input.packs.some((pack) => pack.lines.length > 0)),
    staleTime: 30_000,
  });
}

export type PlaceOrderResult =
  | { kind: 'placed'; data: CreateOrderData }
  | { kind: 'quote_changed'; quote: CheckoutQuote; reason: string };

/**
 * create-order with the persisted idempotency key (master §13.3). A retry of
 * the same checkout (network error, process death) reuses the key, so the
 * server returns the same order instead of creating another.
 */
export async function placeOrder(
  input: CheckoutInput,
  quote: CheckoutQuote,
  imageUrls: string[],
): Promise<PlaceOrderResult> {
  const store = useCheckoutStore.getState();
  let pending = store.begin(quote.quoteId, imageUrls);
  const send = async (key: string) =>
    apiPost(
      'create-order',
      createOrderDataSchema,
      { ...input, quoteId: quote.quoteId, idempotencyKey: key, returnUrl: paymentReturnUrl() },
      { token: await accessToken() },
    );
  try {
    let data: CreateOrderData;
    try {
      data = await send(pending.idempotencyKey);
    } catch (error) {
      // The key already created a different order (cart changed since): new checkout, new key.
      if (
        error instanceof ApiClientError &&
        error.code === 'CONFLICT' &&
        /different order/.test(error.message)
      ) {
        pending = useCheckoutStore.getState().rotateKey() ?? pending;
        data = await send(pending.idempotencyKey);
      } else {
        throw error;
      }
    }
    useCheckoutStore.getState().attachOrder({
      orderId: data.order.id,
      orderNumber: data.order.orderNumber,
      sessionExpiresAt:
        data.paymentAction.type === 'hosted_checkout' ? data.paymentAction.expiresAt : null,
    });
    return { kind: 'placed', data };
  } catch (error) {
    if (error instanceof ApiClientError && error.code === 'QUOTE_CHANGED') {
      const payload = quoteChangedPayloadSchema.safeParse(error.payload);
      if (payload.success)
        return { kind: 'quote_changed', quote: payload.data.quote, reason: payload.data.reason };
    }
    throw error;
  }
}

let browserOpen = false;
/** True while the payment page is open: the return link is then handled by the auth session. */
export const isPaymentBrowserOpen = () => browserOpen;

/**
 * Opens the hosted payment page in Custom Tabs (ADR-0008). Whatever the
 * outcome (return link, cancel, dismissal), the caller asks the server next.
 */
export async function openHostedCheckout(action: PaymentAction): Promise<'returned' | 'dismissed'> {
  if (action.type !== 'hosted_checkout') return 'returned';
  browserOpen = true;
  try {
    const result = await WebBrowser.openAuthSessionAsync(action.url, paymentReturnUrl(), {
      showInRecents: true,
    });
    return result.type === 'success' ? 'returned' : 'dismissed';
  } finally {
    browserOpen = false;
  }
}

export async function resumePayment(orderId: string): Promise<PaymentAction> {
  const data = await apiPost(
    'resume-payment',
    resumePaymentDataSchema,
    { orderId, returnUrl: paymentReturnUrl() },
    { token: await accessToken() },
  );
  const expiresAt =
    data.paymentAction.type === 'hosted_checkout' ? data.paymentAction.expiresAt : null;
  const pending = useCheckoutStore.getState().pending;
  if (pending?.orderId === orderId) {
    useCheckoutStore.getState().attachOrder({
      orderId,
      orderNumber: pending.orderNumber ?? '',
      sessionExpiresAt: expiresAt,
    });
  }
  return data.paymentAction;
}

/** Server order status; polls while the payment is being confirmed. */
export function useOrderStatus(orderId: string | null, poll: boolean) {
  return useQuery({
    queryKey: checkoutKeys.status(orderId ?? ''),
    queryFn: async ({ signal }) =>
      apiGet(
        'get-order-status',
        orderStatusDataSchema,
        { orderId: orderId ?? '' },
        {
          token: await accessToken(),
          signal,
        },
      ),
    enabled: Boolean(orderId),
    // Only while the server still awaits the payment.
    refetchInterval: (q) => (poll && q.state.data?.status === 'pending_payment' ? 2500 : false),
    staleTime: 0,
  });
}

export type OrderGroup = (typeof ORDER_LIST_GROUPS)[number];

/** The customer's own orders (Orders tab). */
export function useOrderList(group: OrderGroup, enabled: boolean) {
  return useQuery({
    queryKey: checkoutKeys.orders(group),
    queryFn: async () => {
      const { data, error } = await supabase().rpc('customer_order_list', { p_group: group });
      if (error) throw error;
      return z.array(orderListItemSchema).parse(data);
    },
    enabled,
  });
}

/** Refreshes order data after a payment hand-off or a terminal state. */
export function useInvalidateOrders() {
  const queryClient = useQueryClient();
  return useCallback(
    (orderId?: string) => {
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      if (orderId) void queryClient.invalidateQueries({ queryKey: checkoutKeys.status(orderId) });
    },
    [queryClient],
  );
}

/**
 * Delivery code for the order owner (ADR-0010/0015). Fetched on demand and
 * kept only in screen state: never cached, logged or put in notifications.
 */
export async function fetchDeliveryCode(orderId: string) {
  return apiGet(
    'get-delivery-otp',
    deliveryOtpDataSchema,
    { orderId },
    { token: await accessToken() },
  );
}
