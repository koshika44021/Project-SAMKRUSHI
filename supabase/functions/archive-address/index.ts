import { archiveAddressRequestSchema, toFieldErrors } from '@samkrushi/shared';
import { customerClient, mapRpcError, readJson } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';

/**
 * POST /functions/v1/archive-address — signed-in customer. Body:
 * { addressId, expectedVersion }. Soft archive (founder decision 25): orders
 * keep their own address snapshot. The default flag is cleared; no other
 * address is promoted silently.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to manage addresses.');

  const body = archiveAddressRequestSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Invalid request.',
      toFieldErrors(body.error),
    );
  }
  const { error } = await caller.client.rpc('customer_archive_address', {
    p_address_id: body.data.addressId,
    p_expected_version: body.data.expectedVersion,
    p_request_id: requestId,
  });
  if (error) {
    const mapped = mapRpcError(error);
    if (mapped.code === 'INTERNAL_ERROR')
      log('error', 'archive_address_failed', { requestId, sqlstate: error.code });
    return jsonError(req, requestId, mapped.code, mapped.message);
  }
  log('info', 'archive_address', { requestId });
  return jsonOk(req, requestId, { id: body.data.addressId, archived: true });
});
