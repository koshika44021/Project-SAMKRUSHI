import {
  createRefundDataSchema,
  createRefundRequestSchema,
  toFieldErrors,
} from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { customerClient, mapRpcError, readJson } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';
import { razorpayConfig } from '../_shared/razorpay.ts';
import { type RefundSubmission, submitRefund } from '../_shared/refunds.ts';

/**
 * POST /functions/v1/create-refund — staff JWT, called by the admin-web
 * server. Body: { refundId } to submit an existing request (created by a
 * cancellation or exception), or { orderId, amountPaise?, reason,
 * idempotencyKey } to request + submit. Finance/super may do both;
 * operations may submit only the refund their cancellation created (checked
 * in the database). The database bounds the amount (captured − prior
 * refunds); submission is duplicate-safe (see _shared/refunds.ts).
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in again.');
  const body = createRefundRequestSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Please correct the refund.',
      toFieldErrors(body.error),
    );
  }
  const config = razorpayConfig();
  if (!config)
    return jsonError(req, requestId, 'SERVICE_UNAVAILABLE', 'Refunds are not available right now.');

  let refundId: string;
  if ('refundId' in body.data) {
    refundId = body.data.refundId;
  } else {
    const { data, error } = await caller.client.rpc('admin_request_refund', {
      p_order_id: body.data.orderId,
      p_amount_paise: body.data.amountPaise ?? null,
      p_reason: body.data.reason,
      p_idempotency_key: body.data.idempotencyKey,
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
    refundId = (data as { refundId: string }).refundId;
  }

  // Role re-check (and current state) for the submission.
  const { data: submission, error } = await caller.client.rpc('admin_refund_for_submission', {
    p_refund_id: refundId,
    p_request_id: requestId,
  });
  if (error) {
    const mapped = mapRpcError(error);
    return jsonError(req, requestId, mapped.code, mapped.message);
  }
  try {
    const status = await submitRefund(
      serviceClient(),
      config,
      submission as RefundSubmission,
      requestId,
    );
    log('info', 'create_refund', { requestId, status });
    return jsonOk(req, requestId, createRefundDataSchema.parse({ refundId, status }));
  } catch {
    log('error', 'create_refund_failed', { requestId });
    return jsonError(
      req,
      requestId,
      'INTERNAL_ERROR',
      'The refund could not be recorded. Check its status before retrying.',
    );
  }
});
