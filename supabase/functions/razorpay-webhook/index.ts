import { normalizeRazorpayWebhook, verifyRazorpaySignature } from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { jsonError, jsonOk, log, requestIdFrom } from '../_shared/http.ts';
import { razorpayConfig } from '../_shared/razorpay.ts';

/**
 * POST /functions/v1/razorpay-webhook — Razorpay only (master §7 Payment).
 * Authenticated by signature, not session: hex HMAC-SHA256 of the EXACT raw
 * body with RAZORPAY_WEBHOOK_SECRET (`X-Razorpay-Signature`). The unique
 * `X-Razorpay-Event-Id` makes delivery idempotent; the database checks the
 * provider order, amount and currency, confirms at most once and quarantines
 * mismatches (payment exceptions). Already-processed events return 200.
 * Never logs payloads or secrets.
 */
const MAX_BODY = 65_536;

Deno.serve(async (req) => {
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');
  const config = razorpayConfig();
  if (!config) {
    log('error', 'webhook_not_configured', { requestId });
    return jsonError(req, requestId, 'SERVICE_UNAVAILABLE', 'Not configured.');
  }

  const raw = await req.text();
  if (raw.length === 0 || raw.length > MAX_BODY) {
    return jsonError(req, requestId, 'VALIDATION_ERROR', 'Invalid body.');
  }
  const verified = await verifyRazorpaySignature(
    raw,
    req.headers.get('x-razorpay-signature'),
    config.webhookSecret,
  );
  if (!verified) {
    log('error', 'webhook_signature_invalid', { requestId });
    return jsonError(req, requestId, 'UNAUTHENTICATED', 'Invalid signature.');
  }
  const eventId = req.headers.get('x-razorpay-event-id') ?? '';
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return jsonError(req, requestId, 'VALIDATION_ERROR', 'Invalid JSON.');
  }
  const event = normalizeRazorpayWebhook(body, eventId, true);
  if (!event) return jsonError(req, requestId, 'VALIDATION_ERROR', 'Unrecognised event.');

  const { data, error } = await serviceClient().rpc('service_record_payment_event', {
    p_event: event,
  });
  if (error) {
    // Non-2xx makes Razorpay retry; the event id keeps retries idempotent.
    log('error', 'webhook_record_failed', {
      requestId,
      sqlstate: error.code,
      eventType: event.eventType,
    });
    return jsonError(req, requestId, 'INTERNAL_ERROR', 'Could not record the event.');
  }
  const result = (data as { result?: string } | null)?.result ?? 'unknown';
  log('info', 'webhook', { requestId, eventType: event.eventType, result });
  return jsonOk(req, requestId, { received: true, result });
});
