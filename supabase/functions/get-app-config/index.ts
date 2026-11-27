import { appConfigDataSchema } from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';

/**
 * GET /functions/v1/get-app-config — public. Customer-safe settings only
 * (`app_settings.is_customer_visible`), published policy versions and the
 * server business date. No secrets, limits or staff settings (ADR-0013).
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'GET') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use GET.');
  try {
    const { data, error } = await serviceClient().rpc('get_customer_app_config');
    if (error) throw error;
    const parsed = appConfigDataSchema.parse(data);
    return jsonOk(req, requestId, parsed);
  } catch (error) {
    log('error', 'get_app_config_failed', {
      requestId,
      code: (error as { code?: string }).code ?? 'unknown',
    });
    return jsonError(
      req,
      requestId,
      'SERVICE_UNAVAILABLE',
      'Configuration is temporarily unavailable.',
    );
  }
});
