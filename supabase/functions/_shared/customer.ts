import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ApiErrorCode } from '@samkrushi/shared';

/**
 * Customer-facing helpers (ADR-0013). Customer mutations run with the
 * CALLER's JWT so the database functions act on auth.uid() only; the service
 * role is never used for customer-owned rows.
 */
export async function customerClient(
  req: Request,
): Promise<{ client: SupabaseClient; userId: string } | null> {
  const header = req.headers.get('authorization') ?? '';
  const token = header.match(/^Bearer\s+(.+)$/i)?.[1];
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!token || !url || !anonKey) return null;
  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  return { client, userId: data.user.id };
}

const SQLSTATE: Record<string, ApiErrorCode> = {
  PT403: 'FORBIDDEN',
  PT404: 'NOT_FOUND',
  PT409: 'CONFLICT',
  PT422: 'VALIDATION_ERROR',
  PT503: 'SERVICE_UNAVAILABLE',
  '42501': 'FORBIDDEN',
  '22P02': 'VALIDATION_ERROR',
  '23514': 'VALIDATION_ERROR',
};

const SAFE_MESSAGES: Record<string, string> = {
  version_conflict: 'This address was changed elsewhere. Reload and try again.',
  checkout_not_configured: 'Checkout is not available right now. Please try again later.',
  idempotency_key_reused:
    'This checkout was already used for a different order. Start checkout again.',
  insufficient_stock: 'Some items just sold out. Review your cart and try again.',
  'quote not found': 'Your order summary expired. Review your cart and try again.',
  order_not_payable: 'This order can no longer be paid.',
  'order not found': 'Order not found.',
  // Milk bookings (ADR-0022 §3–§4).
  booking_not_payable: 'This milk booking can no longer be paid.',
  'booking not found': 'Milk booking not found.',
  milk_limit_reached: 'A day just sold out. Review your booking and try again.',
  wallet_insufficient: 'Your wallet balance changed. Review the payment again.',
  // Changing and cancelling paid milk days (ADR-0022 §5).
  milk_day_closed: 'This day can no longer be changed.',
  milk_change_pending: 'The last change to this day is waiting for its payment.',
  'milk day not found': 'This day has no paid milk of this size.',
};

/** Maps a PostgREST error to an envelope code + safe message (+ field). */
export function mapRpcError(error: { code?: string; message?: string; details?: string | null }): {
  code: ApiErrorCode;
  message: string;
  field?: string;
} {
  const code = SQLSTATE[error.code ?? ''] ?? 'INTERNAL_ERROR';
  if (code === 'INTERNAL_ERROR')
    return { code, message: 'Something went wrong. Please try again.' };
  if (code === 'FORBIDDEN') return { code, message: 'You do not have permission to do this.' };
  if (code === 'SERVICE_UNAVAILABLE')
    return { code, message: SAFE_MESSAGES.checkout_not_configured ?? 'Please try again later.' };
  const message = SAFE_MESSAGES[error.message ?? ''] ?? error.message ?? 'Request failed.';
  const field =
    typeof error.details === 'string' &&
    /^[a-zA-Z]+$/.test(error.details) &&
    code === 'VALIDATION_ERROR'
      ? error.details
      : undefined;
  return { code, message, ...(field ? { field } : {}) };
}

/** Reads a JSON body (≤ 16 KB) or returns null. */
export async function readJson(req: Request): Promise<unknown> {
  const text = await req.text();
  if (text.length > 16_384) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** The RPC error detail (e.g. why an order is not payable), if it is a safe token. */
export function rpcDetail(error: { details?: string | null }): string | null {
  return typeof error.details === 'string' && /^[a-z_]{1,40}$/.test(error.details)
    ? error.details
    : null;
}
