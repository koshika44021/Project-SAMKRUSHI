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
 * Milk bookings past their hold go the same way (ADR-0022 §4); expiring one
 * gives its bottles back to the daily counts and its wallet part back to the
 * wallet. If the provider cannot be reached the order or booking is left
 * alone (never released blindly). Single-flight; every run is recorded in
 * scheduled_job_runs.
 */
const JOB = 'expire-reservations';

type Outcome = 'confirmed' | 'deferred' | 'provider_error' | 'expire';

/** Asks the provider first; only an order or booking with no payment in flight may expire. */
async function checkProvider(
  db: ReturnType<typeof serviceClient>,
  config: ReturnType<typeof razorpayConfig>,
  providerOrderId: string | null,
  requestId: string,
): Promise<Outcome> {
  if (!providerOrderId) return 'expire';
  if (!config) return 'provider_error';
  try {
    const synced = await syncProviderPayments(
      db,
      config,
      providerOrderId,
      'reconciliation',
      requestId,
    );
    if (synced.captured > 0) return 'confirmed';
    if (synced.authorized > 0) return 'deferred';
    return 'expire';
  } catch {
    return 'provider_error';
  }
}

Deno.serve(async (req) => {
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');
  if (!cronAuthorized(req)) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Not authorised.');

  const db = serviceClient();
  const runId = await startJob(db, JOB, requestId);
  if (!runId) return jsonOk(req, requestId, { skipped: true, reason: 'already running' });
  const counts = {
    candidates: 0,
    expired: 0,
    confirmed: 0,
    deferred: 0,
    providerErrors: 0,
    milkCandidates: 0,
    milkExpired: 0,
    milkConfirmed: 0,
    milkDeferred: 0,
  };
  const config = razorpayConfig();

  try {
    const { data, error } = await db.rpc('service_expired_pending_orders', { p_limit: 100 });
    if (error) throw new Error(`candidates failed: ${error.code}`);
    const candidates = (data ?? []) as { order_id: string; provider_order_id: string | null }[];
    counts.candidates = candidates.length;

    for (const candidate of candidates) {
      const outcome = await checkProvider(db, config, candidate.provider_order_id, requestId);
      if (outcome === 'confirmed') counts.confirmed += 1;
      if (outcome === 'deferred') counts.deferred += 1;
      if (outcome === 'provider_error') counts.providerErrors += 1;
      if (outcome !== 'expire') continue;
      const { data: result, error: expireError } = await db.rpc('service_expire_order', {
        p_order_id: candidate.order_id,
      });
      if (expireError) throw new Error(`expire failed: ${expireError.code}`);
      if ((result as { expired: boolean }).expired) counts.expired += 1;
    }

    const { data: milkData, error: milkError } = await db.rpc(
      'service_expired_pending_milk_bookings',
      { p_limit: 100 },
    );
    if (milkError) throw new Error(`milk candidates failed: ${milkError.code}`);
    const bookings = (milkData ?? []) as { booking_id: string; provider_order_id: string | null }[];
    counts.milkCandidates = bookings.length;

    for (const booking of bookings) {
      const outcome = await checkProvider(db, config, booking.provider_order_id, requestId);
      if (outcome === 'confirmed') counts.milkConfirmed += 1;
      if (outcome === 'deferred') counts.milkDeferred += 1;
      if (outcome === 'provider_error') counts.providerErrors += 1;
      if (outcome !== 'expire') continue;
      const { data: result, error: expireError } = await db.rpc('service_expire_milk_booking', {
        p_booking_id: booking.booking_id,
      });
      if (expireError) throw new Error(`milk expire failed: ${expireError.code}`);
      if ((result as { expired: boolean }).expired) counts.milkExpired += 1;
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
