import {
  deliverySlotsDataSchema,
  deliverySlotsQuerySchema,
  toFieldErrors,
} from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { mapRpcError } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';

/**
 * GET /functions/v1/get-delivery-slots?zoneId=&from=YYYY-MM-DD&days=7 — public.
 * Dates and windows with SERVER-computed state (available | full | closed);
 * cutoffs are checked against server time. Display only in Phase 5: slots are
 * reserved by create-order in Phase 6.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'GET') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use GET.');

  const query = deliverySlotsQuerySchema.safeParse(
    Object.fromEntries(new URL(req.url).searchParams),
  );
  if (!query.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Invalid slot query.',
      toFieldErrors(query.error),
    );
  }
  try {
    const { data, error } = await serviceClient().rpc('get_delivery_slots', {
      p_zone_id: query.data.zoneId,
      ...(query.data.from ? { p_from: query.data.from } : {}),
      ...(query.data.days ? { p_days: query.data.days } : {}),
    });
    if (error) {
      const mapped = mapRpcError(error);
      if (mapped.code === 'NOT_FOUND') {
        return jsonError(req, requestId, 'NOT_FOUND', 'Deliveries are not available in this area.');
      }
      throw error;
    }
    return jsonOk(
      req,
      requestId,
      deliverySlotsDataSchema.parse({ zoneId: query.data.zoneId, days: data }),
    );
  } catch (error) {
    log('error', 'get_delivery_slots_failed', {
      requestId,
      code: (error as { code?: string }).code ?? 'unknown',
    });
    return jsonError(
      req,
      requestId,
      'SERVICE_UNAVAILABLE',
      'Delivery slots are temporarily unavailable.',
    );
  }
});
