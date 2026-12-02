import type { SupabaseClient } from '@supabase/supabase-js';
import { refundOutcome } from '@samkrushi/shared';
import { isProviderError } from './checkout.ts';
import { log } from './http.ts';
import {
  createProviderRefund,
  fetchRefund,
  listPaymentRefunds,
  type RazorpayConfig,
} from './razorpay.ts';

/**
 * Submits a refund to the provider (create-refund and reconcile-payments).
 *
 * Before creating, existing provider refunds of the payment are checked for
 * our refund id (notes.samkrushi_refund_id), so a retry after a crash never
 * refunds twice. A definitive rejection → failed; an unknown outcome
 * (timeout/5xx) → manual_review. "processed" only ever comes from the
 * provider (webhook or lookup).
 */
export interface RefundSubmission {
  refundId: string;
  status: string;
  amountPaise: number;
  providerPaymentId: string | null;
  providerRefundId: string | null;
}

export async function submitRefund(
  service: SupabaseClient,
  config: RazorpayConfig,
  refund: RefundSubmission,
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
    if (error instanceof Error && error.message.startsWith('update refund failed')) throw error;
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
