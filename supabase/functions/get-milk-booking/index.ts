import { milkBookingQuerySchema, milkBookingSummarySchema } from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { rateLimit, syncProviderPayments } from '../_shared/checkout.ts';
import { customerClient, mapRpcError } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';
import { razorpayConfig } from '../_shared/razorpay.ts';

/**
 * GET /functions/v1/get-milk-booking?bookingId= — the booking's customer
 * (ADR-0022 §4). The booking with its days and payment state, for the
 * payment result screen and My milk.
 *
 * A return from the payment page only triggers this call. While the booking
 * waits for payment, a throttled SERVER-SIDE provider lookup may record a
 * capture the webhook hasn't delivered yet (as get-order-status does). The
 * client callback is never trusted.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'GET') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use GET.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to see your milk.');
  const query = milkBookingQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!query.success)
    return jsonError(req, requestId, 'VALIDATION_ERROR', 'bookingId is required.');

  const service = serviceClient();
  const limited = await rateLimit(req, requestId, service, 'orderStatus', caller.userId);
  if (limited) return limited;

  const read = () =>
    caller.client.rpc('customer_get_milk_booking', { p_booking_id: query.data.bookingId });
  let { data, error } = await read();
  if (error) {
    const mapped = mapRpcError(error);
    return jsonError(req, requestId, mapped.code, mapped.message);
  }

  const row = data as { status: string; paymentStatus: string };
  const config = razorpayConfig();
  if (row.status === 'pending_payment' && row.paymentStatus === 'pending' && config) {
    const { data: claim } = await service.rpc('service_claim_milk_provider_check', {
      p_booking_id: query.data.bookingId,
    });
    const claimed = claim as { claimed: boolean; providerOrderId?: string } | null;
    if (claimed?.claimed && claimed.providerOrderId) {
      try {
        const synced = await syncProviderPayments(
          service,
          config,
          claimed.providerOrderId,
          'status_check',
          requestId,
        );
        if (synced.recorded > 0) ({ data, error } = await read());
      } catch {
        // Best effort; the webhook and the jobs remain authoritative.
        log('info', 'status_check_provider_unavailable', { requestId });
      }
    }
  }
  if (error) {
    const mapped = mapRpcError(error);
    return jsonError(req, requestId, mapped.code, mapped.message);
  }
  const parsed = milkBookingSummarySchema.safeParse(data);
  if (!parsed.success) {
    log('error', 'milk_booking_contract_mismatch', { requestId });
    return jsonError(req, requestId, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
  }
  return jsonOk(req, requestId, parsed.data);
});
