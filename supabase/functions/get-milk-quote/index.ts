import { milkBookingRequestSchema, milkQuoteSchema, toFieldErrors } from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { rateLimit } from '../_shared/checkout.ts';
import { customerClient, mapRpcError, readJson } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';

/**
 * POST /functions/v1/get-milk-quote — signed-in customer (ADR-0022 §3).
 * Body: { productId, addressId, useWallet, days: [{ date, skuId, bottles }] }.
 * The server checks the window and each day's cutoff by its own clock, the
 * sizes, a size's maximum a day (counting the customer's other bookings), the
 * bottles left under the daily limit and the address, and splits the total
 * into the wallet part and the online part (decision 106). Non-binding: takes
 * no bottles. Uses the checkout `quote` rate limit.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to book milk.');

  const body = milkBookingRequestSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Please review your booking.',
      toFieldErrors(body.error),
    );
  }
  const limited = await rateLimit(req, requestId, serviceClient(), 'quote', caller.userId);
  if (limited) return limited;

  const { data, error } = await caller.client.rpc('customer_milk_quote', {
    p_request: body.data,
    p_request_id: requestId,
  });
  if (error) {
    const mapped = mapRpcError(error);
    if (mapped.code === 'INTERNAL_ERROR' || mapped.code === 'SERVICE_UNAVAILABLE')
      log('error', 'milk_quote_failed', { requestId, sqlstate: error.code });
    return jsonError(
      req,
      requestId,
      mapped.code,
      mapped.message,
      mapped.field ? [{ field: mapped.field, message: mapped.message }] : undefined,
    );
  }
  const quote = milkQuoteSchema.safeParse(data);
  if (!quote.success) {
    log('error', 'milk_quote_contract_mismatch', { requestId });
    return jsonError(req, requestId, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
  }
  log('info', 'milk_quote', { requestId, canBook: quote.data.canBook, days: quote.data.daysCount });
  return jsonOk(req, requestId, quote.data);
});
