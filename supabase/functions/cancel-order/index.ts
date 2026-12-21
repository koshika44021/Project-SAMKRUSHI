import {
  customerCancelOrderDataSchema,
  customerCancelOrderSchema,
  toFieldErrors,
} from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { rateLimitBy } from '../_shared/checkout.ts';
import { customerClient, mapRpcError, readJson } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';
import { razorpayConfig } from '../_shared/razorpay.ts';
import { type RefundSubmission, submitRefund } from '../_shared/refunds.ts';

/**
 * POST /functions/v1/cancel-order — order owner (decision 42, ADR-0016).
 * Body: { orderId, reasonCode, reasonText? }. Before picking the order is
 * cancelled at once (stock, slot, payment) and a paid order's refund is
 * submitted to Razorpay here; once picking has started a request is created
 * for operations. The database decides which, from order.cancellation_policy.
 * A refund that cannot be submitted now stays `requested` and is retried by
 * reconcile-payments. The wallet part of the order comes back at once
 * (`walletPaise`, decision 106).
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to cancel your order.');
  const body = customerCancelOrderSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Choose a reason.',
      toFieldErrors(body.error),
    );
  }
  const service = serviceClient();
  const limited = await rateLimitBy(
    req,
    requestId,
    service,
    'rate_limit.support',
    'cancelOrder',
    caller.userId,
  );
  if (limited) return limited;

  const { data, error } = await caller.client.rpc('customer_cancel_order', {
    p_order_id: body.data.orderId,
    p_reason_code: body.data.reasonCode,
    p_reason_text: body.data.reasonText ?? null,
    p_request_id: requestId,
  });
  if (error) {
    const mapped = mapRpcError(error);
    return jsonError(
      req,
      requestId,
      mapped.code,
      mapped.message,
      mapped.field ? [{ field: mapped.field, message: mapped.message }] : undefined,
    );
  }
  const result = data as Record<string, unknown>;
  if (result.outcome === 'requested') {
    log('info', 'cancellation_requested', { requestId });
    return jsonOk(req, requestId, customerCancelOrderDataSchema.parse(result));
  }

  let refundStatus: string | null = null;
  const refundId = typeof result.refundId === 'string' ? result.refundId : null;
  if (refundId) {
    refundStatus = 'requested';
    const config = razorpayConfig();
    if (config) {
      try {
        const { data: submission } = await service.rpc('service_refund_submission', {
          p_refund_id: refundId,
        });
        if (submission)
          refundStatus = await submitRefund(
            service,
            config,
            submission as RefundSubmission,
            requestId,
          );
      } catch {
        log('error', 'cancel_refund_submit_failed', { requestId });
      }
    }
  }
  log('info', 'order_cancelled_by_customer', { requestId, refundStatus });
  return jsonOk(
    req,
    requestId,
    customerCancelOrderDataSchema.parse({ ...result, refundId, refundStatus }),
  );
});
