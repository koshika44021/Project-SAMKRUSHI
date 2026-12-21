import {
  createMilkBookingDataSchema,
  createMilkBookingRequestSchema,
  milkBookingSummarySchema,
  milkQuoteSchema,
  type PaymentAction,
  toFieldErrors,
} from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import {
  ensureMilkProviderOrder,
  isProviderError,
  milkCheckoutAction,
  rateLimit,
  returnUrlAllowed,
} from '../_shared/checkout.ts';
import { customerClient, mapRpcError, readJson, rpcDetail } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';
import { razorpayConfig } from '../_shared/razorpay.ts';

/**
 * POST /functions/v1/create-milk-booking — signed-in customer (ADR-0022 §3–§4).
 * Body: the milk request + { quoteId, idempotencyKey, returnUrl }.
 *
 * One transaction (customer JWT) recomputes the quote under the wallet and
 * day locks, takes the bottles, pays from the wallet first and holds the rest.
 * A booking the wallet covers is confirmed at once (decision 106). Otherwise
 * the Razorpay order for the online part is created on the server and a
 * single-use hosted-checkout session is issued, as for orders. If the provider
 * order can't be created for a NEW booking, the booking is released: the
 * bottles and the wallet part come back (compensation).
 *
 * Retrying with the same idempotency key returns the same booking.
 * 409 QUOTE_CHANGED carries the new quote in `error.payload`.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to book milk.');

  const body = createMilkBookingRequestSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Please review your booking.',
      toFieldErrors(body.error),
    );
  }
  const { quoteId, idempotencyKey, returnUrl, ...request } = body.data;
  if (!returnUrlAllowed(returnUrl)) {
    return jsonError(req, requestId, 'VALIDATION_ERROR', 'Unsupported return link.', [
      { field: 'returnUrl', message: 'Unsupported return link.' },
    ]);
  }
  const service = serviceClient();
  const limited = await rateLimit(req, requestId, service, 'createOrder', caller.userId);
  if (limited) return limited;

  const { data, error } = await caller.client.rpc('customer_create_milk_booking', {
    p_request: request,
    p_quote_id: quoteId,
    p_idempotency_key: idempotencyKey,
    p_request_id: requestId,
  });
  if (error) {
    const mapped = mapRpcError(error);
    if (mapped.code === 'INTERNAL_ERROR')
      log('error', 'create_milk_booking_failed', { requestId, sqlstate: error.code });
    return jsonError(req, requestId, mapped.code, mapped.message);
  }

  const result = data as { outcome: string; reason?: string; quote?: unknown; booking?: unknown };
  if (result.outcome === 'quote_changed') {
    const quote = milkQuoteSchema.safeParse(result.quote);
    if (!quote.success) {
      log('error', 'create_milk_booking_quote_contract_mismatch', { requestId });
      return jsonError(req, requestId, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
    }
    log('info', 'create_milk_booking_quote_changed', { requestId, reason: result.reason });
    return jsonError(
      req,
      requestId,
      'QUOTE_CHANGED',
      'Your booking changed. Please review it again.',
      undefined,
      { reason: result.reason, quote: quote.data },
    );
  }

  const booking = milkBookingSummarySchema.parse(result.booking);
  const outcome = result.outcome === 'existing' ? 'existing' : 'created';
  let paymentAction: PaymentAction;

  if (booking.onlinePaise === 0) {
    paymentAction = { type: 'none', reason: 'wallet_paid' };
  } else if (booking.paymentStatus !== 'pending') {
    paymentAction = { type: 'none', reason: 'already_paid' };
  } else if (booking.status !== 'pending_payment') {
    paymentAction = { type: 'none', reason: 'order_closed' };
  } else {
    // Known only now: whether the wallet left a part to pay online.
    const config = razorpayConfig();
    if (!config) {
      log('error', 'payment_provider_not_configured', { requestId });
      if (outcome === 'created') {
        await service.rpc('service_cancel_unpaid_milk_booking', {
          p_booking_id: booking.id,
          p_reason: 'Payment could not be started',
        });
      }
      return jsonError(
        req,
        requestId,
        'SERVICE_UNAVAILABLE',
        'Online payment is not available right now. Nothing was charged.',
      );
    }
    const { data: payable, error: payableError } = await caller.client.rpc(
      'customer_payable_milk_booking',
      { p_booking_id: booking.id },
    );
    if (payableError) {
      const reason = rpcDetail(payableError);
      paymentAction = {
        type: 'none',
        reason: reason === 'already_paid' ? 'already_paid' : 'order_closed',
      };
    } else {
      try {
        await ensureMilkProviderOrder(
          service,
          config,
          payable as {
            bookingId: string;
            bookingNumber: string;
            amountPaise: number;
            currency: string;
            providerOrderId: string | null;
          },
        );
      } catch (providerError) {
        log('error', 'provider_order_failed', {
          requestId,
          kind: isProviderError(providerError) ? providerError.kind : 'internal',
        });
        if (outcome === 'created') {
          await service.rpc('service_cancel_unpaid_milk_booking', {
            p_booking_id: booking.id,
            p_reason: 'Payment could not be started',
          });
        }
        return jsonError(
          req,
          requestId,
          'SERVICE_UNAVAILABLE',
          "We couldn't start the payment. You have not been charged. Please try again.",
        );
      }
      const action = await milkCheckoutAction(caller.client, booking.id, returnUrl);
      if (!action) {
        log('error', 'checkout_session_failed', { requestId });
        return jsonError(
          req,
          requestId,
          'SERVICE_UNAVAILABLE',
          'Payment could not be opened. Try again from My milk.',
        );
      }
      paymentAction = action;
    }
  }

  log('info', 'create_milk_booking', { requestId, outcome, wallet: booking.walletPaise > 0 });
  return jsonOk(
    req,
    requestId,
    createMilkBookingDataSchema.parse({ outcome, booking, paymentAction }),
  );
});
