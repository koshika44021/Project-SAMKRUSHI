import {
  removeFamilyMemberDataSchema,
  removeFamilyMemberRequestSchema,
  toFieldErrors,
} from '@samkrushi/shared';
import { customerClient, mapRpcError, readJson } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';

/**
 * POST /functions/v1/remove-family-member — signed-in customer (ADR-0019).
 * Body: { memberId, expectedVersion }. The member is deleted; Member 1 (the
 * account holder) can't be removed.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller)
    return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to manage your family.');

  const body = removeFamilyMemberRequestSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Invalid request.',
      toFieldErrors(body.error),
    );
  }

  const { data, error } = await caller.client.rpc('customer_remove_household_member', {
    p_member_id: body.data.memberId,
    p_expected_version: body.data.expectedVersion,
    p_request_id: requestId,
  });
  if (error) {
    const mapped = mapRpcError(error);
    if (mapped.code === 'INTERNAL_ERROR')
      log('error', 'remove_family_member_failed', { requestId, sqlstate: error.code });
    const message =
      error.message === 'version_conflict'
        ? 'This family member was changed elsewhere. Reload and try again.'
        : mapped.message.charAt(0).toUpperCase() + mapped.message.slice(1);
    return jsonError(req, requestId, mapped.code, message);
  }
  log('info', 'remove_family_member', { requestId });
  return jsonOk(req, requestId, removeFamilyMemberDataSchema.parse(data));
});
