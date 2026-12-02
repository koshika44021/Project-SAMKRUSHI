import { refundOutcome } from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { syncProviderPayments } from '../_shared/checkout.ts';
import { jsonError, jsonOk, log, requestIdFrom } from '../_shared/http.ts';
import { cronAuthorized, finishJob, startJob } from '../_shared/jobs.ts';
import { fetchRefund, razorpayConfig } from '../_shared/razorpay.ts';
import { submitRefund } from '../_shared/refunds.ts';

/**
 * POST /functions/v1/reconcile-payments — scheduled (pg_cron, every 5 min),
 * `x-cron-secret` only (master §13.1, ARCH §15.2). Compares pending payments
 * and submitted/ambiguous refunds with the provider. Captures and refund
 * outcomes go through the same idempotent event path as the webhook, so
 * mismatches become payment exceptions; nothing is confirmed or failed
 * without the provider saying so. Authorized-but-uncaptured payments are
 * counted for staff (Razorpay auto-capture should be on, see runbook).
 * Refunds still `requested` (the submitting call failed or never ran, e.g.
 * an automatic cancellation refund) are submitted here, duplicate-safe.
 * `?minAgeSeconds=` (0–3600, default 120) lets ops/tests reconcile younger rows.
 */
const JOB = 'reconcile-payments';

Deno.serve(async (req) => {
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');
  if (!cronAuthorized(req)) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Not authorised.');

  const db = serviceClient();
  const config = razorpayConfig();
  if (!config)
    return jsonError(req, requestId, 'SERVICE_UNAVAILABLE', 'Payment provider not configured.');
  const runId = await startJob(db, JOB, requestId);
  if (!runId) return jsonOk(req, requestId, { skipped: true, reason: 'already running' });
  const counts = {
    payments: 0,
    recorded: 0,
    authorizedAwaitingCapture: 0,
    refunds: 0,
    refundsUpdated: 0,
    providerErrors: 0,
  };

  try {
    const requested = Number(new URL(req.url).searchParams.get('minAgeSeconds') ?? '120');
    const minAge =
      Number.isInteger(requested) && requested >= 0 && requested <= 3600 ? requested : 120;
    const { data, error } = await db.rpc('service_reconciliation_candidates', {
      p_limit: 100,
      p_min_age_seconds: minAge,
    });
    if (error) throw new Error(`candidates failed: ${error.code}`);
    const candidates = data as {
      payments: { orderId: string; providerOrderId: string }[];
      refunds: {
        refundId: string;
        providerRefundId: string | null;
        providerPaymentId: string | null;
        status: string;
        amountPaise: number;
      }[];
    };

    for (const payment of candidates.payments) {
      counts.payments += 1;
      try {
        const synced = await syncProviderPayments(
          db,
          config,
          payment.providerOrderId,
          'reconciliation',
          requestId,
        );
        counts.recorded += synced.recorded;
        counts.authorizedAwaitingCapture += synced.authorized;
      } catch {
        counts.providerErrors += 1;
      }
    }

    for (const refund of candidates.refunds) {
      counts.refunds += 1;
      if (refund.status === 'requested') {
        // Never submitted: submit now (checks the provider first, no duplicates).
        try {
          await submitRefund(db, config, refund, requestId);
          counts.refundsUpdated += 1;
        } catch {
          counts.providerErrors += 1;
        }
        continue;
      }
      if (!refund.providerRefundId) continue; // manual_review without a provider id: staff checks the dashboard
      try {
        const outcome = refundOutcome((await fetchRefund(config, refund.providerRefundId)).status);
        if (!outcome || outcome === refund.status) continue;
        const { error: updateError } = await db.rpc('service_update_refund', {
          p_refund_id: refund.refundId,
          p_outcome: outcome,
          p_provider_refund_id: refund.providerRefundId,
        });
        if (updateError) throw new Error(`refund update failed: ${updateError.code}`);
        counts.refundsUpdated += 1;
      } catch (refundError) {
        if (refundError instanceof Error && refundError.message.startsWith('refund update failed'))
          throw refundError;
        counts.providerErrors += 1;
      }
    }

    await finishJob(db, runId, 'succeeded', counts);
    if (counts.authorizedAwaitingCapture > 0)
      log('error', 'payments_authorized_not_captured', { requestId, ...counts });
    log('info', 'job_finished', { requestId, job: JOB, ...counts });
    return jsonOk(req, requestId, counts);
  } catch (error) {
    await finishJob(
      db,
      runId,
      'failed',
      counts,
      error instanceof Error ? error.message : 'job failed',
    );
    log('error', 'job_failed', { requestId, job: JOB });
    return jsonError(req, requestId, 'INTERNAL_ERROR', 'Job failed.');
  }
});
