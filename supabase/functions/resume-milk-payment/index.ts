import {
  resumeMilkPaymentDataSchema,
  resumeMilkPaymentRequestSchema,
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
 * POST /functions/v1/resume-milk-payment — signed-in customer (ADR-0022 §4).
 * Body: { bookingId, returnUrl }. A fresh hosted-checkout session for an OWNED
 * booking that still waits for its online part and whose hold is active. Never
 * creates a booking; creates the provider order if an earlier attempt couldn't.
 */
const NOT_PAYABLE: Record<string, string> = {
  already_paid: 'This milk booking is already paid.',
  booking_closed: 'This milk booking is closed.',
  hold_expired: 'The time to pay for this booking has ended. Please book again.',
  under_review: 'This payment is being reviewed. Please contact support.',
  not_online: 'This booking was paid from your wallet; there is nothing to pay online.',
};

Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to pay.');

  const body = resumeMilkPaymentRequestSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Invalid request.',
      toFieldErrors(body.error),
    );
  }
  if (!returnUrlAllowed(body.data.returnUrl)) {
    return jsonError(req, requestId, 'VALIDATION_ERROR', 'Unsupported return link.', [
      { field: 'returnUrl', message: 'Unsupported return link.' },
    ]);
  }
  const service = serviceClient();
  const limited = await rateLimit(req, requestId, service, 'resumePayment', caller.userId);
  if (limited) return limited;
  const config = razorpayConfig();
  if (!config) {
    log('error', 'payment_provider_not_configured', { requestId });
    return jsonError(
      req,
      requestId,
      'SERVICE_UNAVAILABLE',
      'Online payment is not available right now.',
    );
  }

  const { data: payable, error } = await caller.client.rpc('customer_payable_milk_booking', {
    p_booking_id: body.data.bookingId,
  });
  if (error) {
    const reason = rpcDetail(error);
    if (reason && NOT_PAYABLE[reason])
      return jsonError(req, requestId, 'CONFLICT', NOT_PAYABLE[reason]);
    const mapped = mapRpcError(error);
    return jsonError(req, requestId, mapped.code, mapped.message);
  }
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
    return jsonError(
      req,
      requestId,
      'SERVICE_UNAVAILABLE',
      'Payment is not available right now. Please try again.',
    );
  }
  const paymentAction = await milkCheckoutAction(
    caller.client,
    body.data.bookingId,
    body.data.returnUrl,
  );
  if (!paymentAction) {
    return jsonError(
      req,
      requestId,
      'SERVICE_UNAVAILABLE',
      'Payment could not be opened. Please try again.',
    );
  }
  log('info', 'resume_milk_payment', { requestId });
  return jsonOk(
    req,
    requestId,
    resumeMilkPaymentDataSchema.parse({ bookingId: body.data.bookingId, paymentAction }),
  );
});
