import {
  resumePaymentDataSchema,
  resumePaymentRequestSchema,
  toFieldErrors,
} from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import {
  ensureProviderOrder,
  hostedCheckoutAction,
  isProviderError,
  rateLimit,
  returnUrlAllowed,
} from '../_shared/checkout.ts';
import { customerClient, mapRpcError, readJson, rpcDetail } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';
import { razorpayConfig } from '../_shared/razorpay.ts';

/**
 * POST /functions/v1/resume-payment — signed-in customer (master §7, ADR-0008).
 * Body: { orderId, returnUrl }. Issues a fresh hosted-checkout session for an
 * OWNED `pending_payment` order whose hold is still active. Never creates an
 * order; creates the provider order if an earlier attempt could not.
 */
const NOT_PAYABLE: Record<string, string> = {
  already_paid: 'This order is already paid.',
  order_closed: 'This order is closed.',
  hold_expired: 'The time to pay for this order has ended. Please place a new order.',
  under_review: 'This payment is being reviewed. Please contact support.',
  not_online: 'This order does not need an online payment.',
};

Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to pay.');

  const body = resumePaymentRequestSchema.safeParse(await readJson(req));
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

  const { data: payable, error } = await caller.client.rpc('customer_payable_order', {
    p_order_id: body.data.orderId,
  });
  if (error) {
    const reason = rpcDetail(error);
    if (reason && NOT_PAYABLE[reason])
      return jsonError(req, requestId, 'CONFLICT', NOT_PAYABLE[reason]);
    const mapped = mapRpcError(error);
    return jsonError(req, requestId, mapped.code, mapped.message);
  }
  try {
    await ensureProviderOrder(
      service,
      config,
      payable as {
        orderId: string;
        orderNumber: string;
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
  const paymentAction = await hostedCheckoutAction(
    caller.client,
    body.data.orderId,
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
  log('info', 'resume_payment', { requestId });
  return jsonOk(
    req,
    requestId,
    resumePaymentDataSchema.parse({ orderId: body.data.orderId, paymentAction }),
  );
});
