import {
  changeMilkDayDataSchema,
  changeMilkDayRequestSchema,
  milkChangeQuoteSchema,
  milkDayChangeSchema,
  type PaymentAction,
  toFieldErrors,
} from '@samkrushi/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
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

/** Compensation: the change booking's bottles and wallet part come back; the change is cancelled. */
async function releaseChange(service: SupabaseClient, bookingId: string): Promise<void> {
  await service.rpc('service_cancel_unpaid_milk_booking', {
    p_booking_id: bookingId,
    p_reason: 'Payment could not be started',
  });
}

/**
 * POST /functions/v1/change-milk-day — signed-in customer (ADR-0022 §5; decisions 107, 109).
 * Body: the get-milk-change-quote request + { expectedDifferencePaise, idempotencyKey,
 * returnUrl }.
 *
 * One transaction (customer JWT) recomputes the change under the wallet, day and line locks; a
 * result other than the one the app showed (`expectedDifferencePaise`) answers 409
 * QUOTE_CHANGED with the new quote in `error.payload`. Less milk is credited to the wallet at
 * once. More milk is a change booking paid from the wallet first (decision 106); when an online
 * part is left, the Razorpay order is created on the server and a single-use hosted-checkout
 * session is issued, as for bookings, and the day keeps its old milk until the capture. If the
 * provider order can't be created for a NEW change, its booking is released: the bottles and
 * the wallet part come back and the change is cancelled (compensation).
 *
 * Retrying with the same idempotency key returns the same change (`existing`).
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to change your milk.');

  const body = changeMilkDayRequestSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Please review the change.',
      toFieldErrors(body.error),
    );
  }
  const { idempotencyKey, returnUrl, ...request } = body.data;
  if (!returnUrlAllowed(returnUrl)) {
    return jsonError(req, requestId, 'VALIDATION_ERROR', 'Unsupported return link.', [
      { field: 'returnUrl', message: 'Unsupported return link.' },
    ]);
  }
  const service = serviceClient();
  const limited = await rateLimit(req, requestId, service, 'createOrder', caller.userId);
  if (limited) return limited;

  const { data, error } = await caller.client.rpc('customer_change_milk_day', {
    p_request: request,
    p_idempotency_key: idempotencyKey,
    p_request_id: requestId,
  });
  if (error) {
    const mapped = mapRpcError(error);
    if (mapped.code === 'INTERNAL_ERROR')
      log('error', 'change_milk_day_failed', { requestId, sqlstate: error.code });
    return jsonError(
      req,
      requestId,
      mapped.code,
      mapped.message,
      mapped.field ? [{ field: mapped.field, message: mapped.message }] : undefined,
    );
  }

  const result = data as { outcome: string; reason?: string; quote?: unknown; change?: unknown };
  if (result.outcome === 'quote_changed') {
    const quote = milkChangeQuoteSchema.safeParse(result.quote);
    if (!quote.success) {
      log('error', 'change_milk_day_quote_contract_mismatch', { requestId });
      return jsonError(req, requestId, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
    }
    log('info', 'change_milk_day_quote_changed', { requestId, reason: result.reason });
    return jsonError(
      req,
      requestId,
      'QUOTE_CHANGED',
      'This change is different now. Please review it again.',
      undefined,
      { reason: result.reason, quote: quote.data },
    );
  }

  const change = milkDayChangeSchema.parse(result.change);
  const outcome =
    result.outcome === 'existing'
      ? 'existing'
      : result.outcome === 'applied'
        ? 'applied'
        : 'pending_payment';
  let paymentAction: PaymentAction | null = null;

  if (change.status === 'pending_payment' && change.bookingId) {
    const bookingId = change.bookingId;
    const isNew = outcome === 'pending_payment';
    const config = razorpayConfig();
    if (!config) {
      log('error', 'payment_provider_not_configured', { requestId });
      if (isNew) await releaseChange(service, bookingId);
      return jsonError(
        req,
        requestId,
        'SERVICE_UNAVAILABLE',
        'Online payment is not available right now. Nothing was charged.',
      );
    }
    const { data: payable, error: payableError } = await caller.client.rpc(
      'customer_payable_milk_booking',
      { p_booking_id: bookingId },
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
        if (isNew) await releaseChange(service, bookingId);
        return jsonError(
          req,
          requestId,
          'SERVICE_UNAVAILABLE',
          "We couldn't start the payment. You have not been charged. Please try again.",
        );
      }
      const action = await milkCheckoutAction(caller.client, bookingId, returnUrl);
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

  log('info', 'change_milk_day', { requestId, outcome, status: change.status });
  return jsonOk(req, requestId, changeMilkDayDataSchema.parse({ outcome, change, paymentAction }));
});
