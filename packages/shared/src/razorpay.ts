/**
 * Razorpay integration helpers (ADR-0008, ADR-0014). Runtime-neutral: only
 * WebCrypto (`globalThis.crypto.subtle`), available in Deno, Node 24 and
 * browsers. Secrets are passed in by server code and never logged.
 *
 * Normalized events are what `service_record_payment_event` consumes. The
 * stored payload is REDACTED: ids, amounts, status, method and error code
 * only — never email, phone, VPA, card or bank details.
 */

export interface NormalizedPaymentEvent {
  eventId: string;
  eventType: string;
  source: 'webhook' | 'status_check' | 'reconciliation';
  signatureVerified: boolean;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  providerRefundId: string | null;
  /** Our refund id from the provider notes (matches early refund webhooks). */
  refundRef: string | null;
  amountPaise: number | null;
  currency: string | null;
  errorCode: string | null;
  errorDescription: string | null;
  payload: Record<string, unknown>;
}

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return toHex(await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(message)));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Razorpay webhook signature: hex HMAC-SHA256 of the EXACT raw request body
 * with the webhook secret, sent in `X-Razorpay-Signature`.
 */
export async function verifyRazorpaySignature(
  rawBody: string,
  signature: string | null,
  secret: string,
): Promise<boolean> {
  if (!signature || secret.length < 8 || !/^[0-9a-f]{64}$/.test(signature)) return false;
  return constantTimeEqual(await hmacSha256Hex(secret, rawBody), signature);
}

type Json = Record<string, unknown>;
const asRecord = (value: unknown): Json =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};
const str = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 && value.length <= 200 ? value : null;
const int = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) ? value : null;

/** Only the fields needed for audit/reconciliation (ARCH §7.8). */
function redactEntity(entity: Json): Json {
  const out: Json = {};
  for (const key of [
    'id',
    'entity',
    'amount',
    'currency',
    'status',
    'order_id',
    'payment_id',
    'method',
    'captured',
    'error_code',
    'error_reason',
    'created_at',
  ]) {
    if (entity[key] !== undefined && entity[key] !== null) out[key] = entity[key];
  }
  return out;
}

/** Normalizes a parsed webhook body. `eventId` comes from `X-Razorpay-Event-Id`. */
export function normalizeRazorpayWebhook(
  body: unknown,
  eventId: string,
  signatureVerified: boolean,
): NormalizedPaymentEvent | null {
  const root = asRecord(body);
  const eventType = str(root.event);
  if (!eventType || !str(eventId)) return null;
  const payload = asRecord(root.payload);
  const payment = asRecord(asRecord(payload.payment).entity);
  const order = asRecord(asRecord(payload.order).entity);
  const refund = asRecord(asRecord(payload.refund).entity);
  const isRefund = eventType.startsWith('refund.');
  const primary = isRefund ? refund : payment;

  return {
    eventId,
    eventType,
    source: 'webhook',
    signatureVerified,
    providerOrderId: str(payment.order_id) ?? str(order.id),
    providerPaymentId: isRefund ? str(refund.payment_id) : str(payment.id),
    providerRefundId: isRefund ? str(refund.id) : null,
    refundRef: isRefund ? str(asRecord(refund.notes).samkrushi_refund_id) : null,
    amountPaise: int(primary.amount) ?? int(order.amount_paid),
    currency: str(primary.currency) ?? str(order.currency),
    errorCode: str(payment.error_code),
    errorDescription: str(payment.error_description),
    payload: {
      event: eventType,
      created_at: root.created_at ?? null,
      ...(Object.keys(payment).length ? { payment: redactEntity(payment) } : {}),
      ...(Object.keys(order).length ? { order: redactEntity(order) } : {}),
      ...(Object.keys(refund).length ? { refund: redactEntity(refund) } : {}),
    },
  };
}

/** A payment entity from `GET /v1/orders/:id/payments` as a status-check / reconciliation event. */
export function providerPaymentToEvent(
  payment: unknown,
  source: 'status_check' | 'reconciliation',
): NormalizedPaymentEvent | null {
  const entity = asRecord(payment);
  const id = str(entity.id);
  const status = str(entity.status);
  if (!id || !status) return null;
  // Only terminal states change anything; "created"/"authorized" stay pending.
  const eventType =
    status === 'captured' || status === 'refunded'
      ? 'payment.captured'
      : status === 'failed'
        ? 'payment.failed'
        : status === 'authorized'
          ? 'payment.authorized'
          : null;
  if (!eventType) return null;
  return {
    // Stable per payment and state: a lookup never records the same fact twice.
    eventId: `lookup:${id}:${eventType}`,
    eventType,
    source,
    signatureVerified: false,
    providerOrderId: str(entity.order_id),
    providerPaymentId: id,
    providerRefundId: null,
    refundRef: null,
    amountPaise: int(entity.amount),
    currency: str(entity.currency),
    errorCode: str(entity.error_code),
    errorDescription: str(entity.error_description),
    payload: { lookup: true, payment: redactEntity(entity) },
  };
}

/** Maps a provider refund status to our refund outcome. */
export function refundOutcome(status: unknown): 'pending' | 'processed' | 'failed' | null {
  if (status === 'processed') return 'processed';
  if (status === 'failed') return 'failed';
  if (status === 'pending' || status === 'created') return 'pending';
  return null;
}
