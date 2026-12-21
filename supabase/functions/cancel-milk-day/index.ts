import {
  cancelMilkDayDataSchema,
  cancelMilkDayRequestSchema,
  toFieldErrors,
} from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { rateLimit } from '../_shared/checkout.ts';
import { customerClient, mapRpcError, readJson } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';

/**
 * POST /functions/v1/cancel-milk-day — signed-in customer (ADR-0022 §5, design m2-app 24).
 * Body: { productId, date, skuId }. Before the day's cutoff its paid milk of that size is
 * cancelled, the bottles go back and the amount goes to the SAMKRUSHI wallet at once
 * (decision 75); other days stay booked. A second call answers `already_cancelled`.
 * 409 when the day has closed or a change to it waits for its payment; 404 when the day has no
 * paid milk of that size. Uses the checkout `createOrder` rate limit.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to change your milk.');

  const body = cancelMilkDayRequestSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Choose the day and the size.',
      toFieldErrors(body.error),
    );
  }
  const limited = await rateLimit(req, requestId, serviceClient(), 'createOrder', caller.userId);
  if (limited) return limited;

  const { data, error } = await caller.client.rpc('customer_cancel_milk_day', {
    p_product_id: body.data.productId,
    p_date: body.data.date,
    p_sku_id: body.data.skuId,
    p_request_id: requestId,
  });
  if (error) {
    const mapped = mapRpcError(error);
    if (mapped.code === 'INTERNAL_ERROR')
      log('error', 'cancel_milk_day_failed', { requestId, sqlstate: error.code });
    return jsonError(
      req,
      requestId,
      mapped.code,
      mapped.message,
      mapped.field ? [{ field: mapped.field, message: mapped.message }] : undefined,
    );
  }
  const result = cancelMilkDayDataSchema.safeParse(data);
  if (!result.success) {
    log('error', 'cancel_milk_day_contract_mismatch', { requestId });
    return jsonError(req, requestId, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
  }
  log('info', 'milk_day_cancelled_by_customer', { requestId, outcome: result.data.outcome });
  return jsonOk(req, requestId, result.data);
});
