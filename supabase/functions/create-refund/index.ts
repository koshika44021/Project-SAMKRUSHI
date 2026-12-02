import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createRefundDataSchema,
  createRefundRequestSchema,
  refundOutcome,
  toFieldErrors,
} from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { isProviderError } from '../_shared/checkout.ts';
import { customerClient, mapRpcError, readJson } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';
import {
  createProviderRefund,
  fetchRefund,
  listPaymentRefunds,
  type RazorpayConfig,
  razorpayConfig,
} from '../_shared/razorpay.ts';

/**
 * POST /functions/v1/create-refund — finance_admin / super_admin (staff JWT,
 * called by the admin-web server). Body: { refundId } to submit an existing
 * request (e.g. created by a cancellation or exception), or
 * { orderId, amountPaise?, reason, idempotencyKey } to request + submit.
 *
 * The database bounds the amount (captured − prior refunds). Before calling
 * the provider, existing provider refunds are checked for our refund id, so
 * a retry after a crash never refunds twice. A definitive rejection → failed;
 * an unknown outcome (timeout/5xx) → manual_review. "processed" only ever
 * comes from the provider (webhook or lookup).
 */
type Submission = {
  refundId: string;
  status: string;
  amountPaise: number;
  providerPaymentId: string | null;
  providerRefundId: string | null;
};

async function submit(
  service: SupabaseClient,
  config: RazorpayConfig,
  refund: Submission,
  requestId: string,
): Promise<string> {
  const update = async (outcome: string, providerRefundId: string | null, note?: string) => {
    const { data, error } = await service.rpc('service_update_refund', {
      p_refund_id: refund.refundId,
      p_outcome: outcome,
      p_provider_refund_id: providerRefundId,
      ...(note ? { p_note: note } : {}),
    });
    if (error) throw new Error(`update refund failed: ${error.code}`);
    return (data as { status: string }).status;
  };

  if (!['requested', 'manual_review'].includes(refund.status)) return refund.status;
  if (!refund.providerPaymentId) return update('failed', null, 'No captured provider payment');

  try {
    if (refund.providerRefundId) {
      const existing = await fetchRefund(config, refund.providerRefundId);
      return update(refundOutcome(existing.status) ?? 'pending', refund.providerRefundId);
    }
    const prior = (await listPaymentRefunds(config, refund.providerPaymentId)).find(
      (r) =>
        (r.notes as Record<string, unknown> | undefined)?.samkrushi_refund_id === refund.refundId,
    );
    if (prior && typeof prior.id === 'string') {
      return update(refundOutcome(prior.status) ?? 'pending', prior.id);
    }
    const created = await createProviderRefund(config, {
      providerPaymentId: refund.providerPaymentId,
      amountPaise: refund.amountPaise,
      refundId: refund.refundId,
    });
    const providerId = typeof created.id === 'string' ? created.id : null;
    return update(refundOutcome(created.status) ?? 'pending', providerId);
  } catch (error) {
    if (isProviderError(error) && error.kind === 'rejected') {
      log('error', 'refund_rejected', { requestId, status: error.status });
      return update('failed', null, error.message);
    }
    log('error', 'refund_outcome_unknown', { requestId });
    return update(
      'manual_review',
      null,
      'Provider outcome unknown; check the provider dashboard before retrying',
    );
  }
}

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
    const status = await submit(serviceClient(), config, submission as Submission, requestId);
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
