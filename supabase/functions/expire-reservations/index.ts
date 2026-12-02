import { serviceClient } from '../_shared/catalog-service.ts';
import { syncProviderPayments } from '../_shared/checkout.ts';
import { jsonError, jsonOk, log, requestIdFrom } from '../_shared/http.ts';
import { cronAuthorized, finishJob, startJob } from '../_shared/jobs.ts';
import { razorpayConfig } from '../_shared/razorpay.ts';

/**
 * POST /functions/v1/expire-reservations — scheduled (pg_cron, every minute),
 * `x-cron-secret` only (master §13.1). For each unpaid order past its hold:
 *   1. ask the provider for the order's payments and record any capture
 *      (that CONFIRMS the order — the hold was still active),
 *   2. defer when a payment is authorized/processing,
 *   3. otherwise expire: cancel, void, release stock and slot.
 * If the provider cannot be reached the order is left alone (never released
 * blindly). Single-flight; every run is recorded in scheduled_job_runs.
 */
const JOB = 'expire-reservations';

Deno.serve(async (req) => {
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');
  if (!cronAuthorized(req)) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Not authorised.');

  const db = serviceClient();
  const runId = await startJob(db, JOB, requestId);
  if (!runId) return jsonOk(req, requestId, { skipped: true, reason: 'already running' });
  const counts = { candidates: 0, expired: 0, confirmed: 0, deferred: 0, providerErrors: 0 };
  const config = razorpayConfig();

  try {
    const { data, error } = await db.rpc('service_expired_pending_orders', { p_limit: 100 });
    if (error) throw new Error(`candidates failed: ${error.code}`);
    const candidates = (data ?? []) as { order_id: string; provider_order_id: string | null }[];
    counts.candidates = candidates.length;

    for (const candidate of candidates) {
      if (candidate.provider_order_id) {
        if (!config) {
          counts.providerErrors += 1;
          continue;
        }
        try {
          const synced = await syncProviderPayments(
            db,
            config,
            candidate.provider_order_id,
            'reconciliation',
            requestId,
          );
          if (synced.captured > 0) {
            counts.confirmed += 1;
            continue;
          }
          if (synced.authorized > 0) {
            counts.deferred += 1;
            continue;
          }
        } catch {
          counts.providerErrors += 1;
          continue;
        }
      }
      const { data: result, error: expireError } = await db.rpc('service_expire_order', {
        p_order_id: candidate.order_id,
      });
      if (expireError) throw new Error(`expire failed: ${expireError.code}`);
      if ((result as { expired: boolean }).expired) counts.expired += 1;
    }
    await finishJob(db, runId, 'succeeded', counts);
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
