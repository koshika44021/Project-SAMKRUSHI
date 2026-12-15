import { checkoutQuoteSchema, checkoutRequestSchema, toFieldErrors } from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { rateLimit } from '../_shared/checkout.ts';
import { customerClient, mapRpcError, readJson } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';

/**
 * POST /functions/v1/get-checkout-quote — signed-in customer (master §4.3 step 6).
 * Body: { packs: [{ packType, lines: [{skuId, quantity}] }], addressId, slotId, paymentMethod }
 * (ADR-0021 §4: one order, one slot and one fee for the packs).
 * Server-calculated lines, fees, tax, total, COD eligibility and issues.
 * Non-binding: reserves nothing. Client prices are stripped by the schema.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to check out.');

  const body = checkoutRequestSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Please review your cart.',
      toFieldErrors(body.error),
    );
  }
  const limited = await rateLimit(req, requestId, serviceClient(), 'quote', caller.userId);
  if (limited) return limited;

  const { data, error } = await caller.client.rpc('customer_get_checkout_quote', {
    p_request: body.data,
    p_request_id: requestId,
  });
  if (error) {
    const mapped = mapRpcError(error);
    if (mapped.code === 'INTERNAL_ERROR' || mapped.code === 'SERVICE_UNAVAILABLE')
      log('error', 'checkout_quote_failed', { requestId, sqlstate: error.code });
    return jsonError(req, requestId, mapped.code, mapped.message);
  }
  const quote = checkoutQuoteSchema.safeParse(data);
  if (!quote.success) {
    log('error', 'checkout_quote_contract_mismatch', { requestId });
    return jsonError(req, requestId, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
  }
  log('info', 'checkout_quote', { requestId, canPlaceOrder: quote.data.canPlaceOrder });
  return jsonOk(req, requestId, quote.data);
});
