import { orderStatusDataSchema, orderStatusQuerySchema } from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { rateLimit, syncProviderPayments } from '../_shared/checkout.ts';
import { customerClient, mapRpcError } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';
import { razorpayConfig } from '../_shared/razorpay.ts';

/**
 * GET /functions/v1/get-order-status?orderId= — order owner (master §7).
 * Safe summary, server-derived timeline, payment state, refunds and
 * cancellation eligibility.
 *
 * A return from the payment page / browser dismissal only triggers this call.
 * While the order awaits payment, a throttled SERVER-SIDE provider lookup may
 * record a capture the webhook has not delivered yet (ADR-0008 §2). The
 * client callback itself is never trusted.
 */
type StatusRow = { status: string; paymentMethod: string };

Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'GET') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use GET.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to see your order.');
  const query = orderStatusQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!query.success) return jsonError(req, requestId, 'VALIDATION_ERROR', 'orderId is required.');

  const service = serviceClient();
  const limited = await rateLimit(req, requestId, service, 'orderStatus', caller.userId);
  if (limited) return limited;

  const read = () =>
    caller.client.rpc('customer_get_order_status', { p_order_id: query.data.orderId });
  let { data, error } = await read();
  if (error) {
    const mapped = mapRpcError(error);
    return jsonError(req, requestId, mapped.code, mapped.message);
  }

  const row = data as StatusRow;
  const config = razorpayConfig();
  if (row.status === 'pending_payment' && row.paymentMethod === 'online' && config) {
    const { data: claim } = await service.rpc('service_claim_provider_check', {
      p_order_id: query.data.orderId,
    });
    const claimed = claim as { claimed: boolean; providerOrderId?: string } | null;
    if (claimed?.claimed && claimed.providerOrderId) {
      try {
        const synced = await syncProviderPayments(
          service,
          config,
          claimed.providerOrderId,
          'status_check',
          requestId,
        );
        if (synced.recorded > 0) ({ data, error } = await read());
      } catch {
        // Provider lookup is best effort here; the webhook and jobs remain authoritative.
        log('info', 'status_check_provider_unavailable', { requestId });
      }
    }
  }
  if (error) {
    const mapped = mapRpcError(error);
    return jsonError(req, requestId, mapped.code, mapped.message);
  }
  const parsed = orderStatusDataSchema.safeParse(data);
  if (!parsed.success) {
    log('error', 'order_status_contract_mismatch', { requestId });
    return jsonError(req, requestId, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
  }
  return jsonOk(req, requestId, parsed.data);
});
