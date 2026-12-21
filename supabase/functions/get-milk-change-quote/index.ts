import {
  milkChangeQuoteSchema,
  milkDayChangeRequestSchema,
  toFieldErrors,
} from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { rateLimit } from '../_shared/checkout.ts';
import { customerClient, mapRpcError, readJson } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';

/**
 * POST /functions/v1/get-milk-change-quote — signed-in customer (ADR-0022 §5).
 * Body: { productId, date, skuId, newSkuId?, bottles, useWallet? }: a paid day's milk of one
 * size to a number of bottles of the same size or another. The server decides by its own clock
 * and prices (decision 109): the bottles that stay keep the price they were booked at; added
 * bottles, or a new size, cost the size's price today; fewer bottles are credited at the price
 * paid. More milk is paid from the wallet first (decision 106). Stateless: nothing is held.
 * Uses the checkout `quote` rate limit.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to change your milk.');

  const body = milkDayChangeRequestSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Please review the change.',
      toFieldErrors(body.error),
    );
  }
  const limited = await rateLimit(req, requestId, serviceClient(), 'quote', caller.userId);
  if (limited) return limited;

  const { data, error } = await caller.client.rpc('customer_milk_change_quote', {
    p_request: body.data,
    p_request_id: requestId,
  });
  if (error) {
    const mapped = mapRpcError(error);
    if (mapped.code === 'INTERNAL_ERROR')
      log('error', 'milk_change_quote_failed', { requestId, sqlstate: error.code });
    return jsonError(
      req,
      requestId,
      mapped.code,
      mapped.message,
      mapped.field ? [{ field: mapped.field, message: mapped.message }] : undefined,
    );
  }
  const quote = milkChangeQuoteSchema.safeParse(data);
  if (!quote.success) {
    log('error', 'milk_change_quote_contract_mismatch', { requestId });
    return jsonError(req, requestId, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
  }
  log('info', 'milk_change_quote', { requestId, canChange: quote.data.canChange });
  return jsonOk(req, requestId, quote.data);
});
