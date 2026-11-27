import { serviceabilityDataSchema, serviceabilityQuerySchema } from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';

/**
 * GET /functions/v1/get-serviceability?pin=NNNNNN — public.
 * result: serviceable | suspended | not_serviceable | invalid_pin. An invalid
 * PIN is a normal 200 result (the app asks the customer to correct it).
 * Coverage comes only from the PIN table, never from city/locality names.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'GET') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use GET.');

  const query = serviceabilityQuerySchema.safeParse(
    Object.fromEntries(new URL(req.url).searchParams),
  );
  if (!query.success) {
    return jsonError(req, requestId, 'VALIDATION_ERROR', 'Enter a PIN code.', [
      { field: 'pin', message: 'Enter a PIN code' },
    ]);
  }
  const pin = query.data.pin.trim();
  try {
    const { data, error } = await serviceClient().rpc('get_serviceability', { p_pin: pin });
    if (error) throw error;
    const result = serviceabilityDataSchema.parse({ pin, ...(data as Record<string, unknown>) });
    log('info', 'get_serviceability', { requestId, result: result.result });
    return jsonOk(req, requestId, result);
  } catch (error) {
    log('error', 'get_serviceability_failed', {
      requestId,
      code: (error as { code?: string }).code ?? 'unknown',
    });
    return jsonError(
      req,
      requestId,
      'SERVICE_UNAVAILABLE',
      'Serviceability is temporarily unavailable.',
    );
  }
});
