import { milkCatalogDataSchema } from '@samkrushi/shared';
import { loadMilkCatalog } from '../_shared/catalog-service.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';
/**
 * GET /functions/v1/get-milk-catalog — public: guests plan milk too and sign
 * in at Continue (ADR-0022 §8). Returns the listed milk products with their
 * bottle sizes, prices, photos and approved nutrient values, the booking
 * window decided by server time (decisions 73, 74, 83) and, for each size,
 * the most bottles one booking can take on each date of the window, so the
 * app never offers a full date (ADR-0022 §2–§3). Booking itself is checked
 * again by the quote.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'GET') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use GET.');
  try {
    const data = milkCatalogDataSchema.parse(await loadMilkCatalog());
    log('info', 'get_milk_catalog', { requestId, products: data.products.length });
    return jsonOk(req, requestId, data);
  } catch (error) {
    log('error', 'get_milk_catalog_failed', {
      requestId,
      code: (error as { code?: string }).code ?? 'unknown',
    });
    return jsonError(req, requestId, 'INTERNAL_ERROR', 'Milk is temporarily unavailable.');
  }
});
