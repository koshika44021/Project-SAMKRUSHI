import { deliveryOtpDataSchema, deliveryOtpQuerySchema } from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { rateLimitBy } from '../_shared/checkout.ts';
import { customerClient, mapRpcError } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';

/**
 * GET /functions/v1/get-delivery-otp?orderId= — order owner (master §7, §13.6;
 * ADR-0010, ADR-0015). Returns the SAME delivery code on every view while
 * the order has an active rider assignment; a new code only after expiry,
 * lockout or reassignment. Rate-limited (`rate_limit.delivery.otpView`).
 * The code is never logged and the response is `no-store`.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'GET') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use GET.');

  const caller = await customerClient(req);
  if (!caller)
    return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to see your delivery code.');
  const query = deliveryOtpQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!query.success) return jsonError(req, requestId, 'VALIDATION_ERROR', 'orderId is required.');

  const limited = await rateLimitBy(
    req,
    requestId,
    serviceClient(),
    'rate_limit.delivery',
    'otpView',
    caller.userId,
  );
  if (limited) return limited;

  const { data, error } = await caller.client.rpc('customer_get_delivery_otp', {
    p_order_id: query.data.orderId,
  });
  if (error) {
    if (error.code === 'PT409') {
      return jsonError(
        req,
        requestId,
        'CONFLICT',
        'The delivery code is shown once a rider is assigned to your order.',
      );
    }
    const mapped = mapRpcError(error);
    if (mapped.code === 'INTERNAL_ERROR' || mapped.code === 'SERVICE_UNAVAILABLE') {
      log('error', 'delivery_otp_failed', { requestId, sqlstate: error.code });
    }
    return jsonError(
      req,
      requestId,
      mapped.code,
      mapped.code === 'SERVICE_UNAVAILABLE'
        ? 'The delivery code is not available right now.'
        : mapped.message,
    );
  }
  const parsed = deliveryOtpDataSchema.safeParse(data);
  if (!parsed.success) {
    log('error', 'delivery_otp_contract_mismatch', { requestId });
    return jsonError(req, requestId, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
  }
  log('info', 'delivery_otp_viewed', { requestId });
  return jsonOk(req, requestId, parsed.data);
});
