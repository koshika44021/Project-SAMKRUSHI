import {
  saveFamilyMemberDataSchema,
  saveFamilyMemberRequestSchema,
  toFieldErrors,
} from '@samkrushi/shared';
import { customerClient, mapRpcError, readJson } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';

/** "you can add up to 10 family members" → "You can add up to 10 family members". */
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * POST /functions/v1/save-family-member — signed-in customer (ADR-0019).
 * Body: { ageGroup, displayName? } adds a member; { memberId, expectedVersion,
 * ageGroup, displayName? } changes one (Member 1 picks its age group this way).
 * Runs with the caller's JWT: the database acts on auth.uid() only and checks
 * the age group, the name and the `family.max_members` limit.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to save your family.');

  const body = saveFamilyMemberRequestSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Please correct the highlighted fields.',
      toFieldErrors(body.error),
    );
  }
  const input = body.data;

  const { data, error } = await caller.client.rpc('customer_save_household_member', {
    // Null adds a member; the generated types don't model nullable arguments.
    p_member_id: (input.memberId ?? null) as string,
    p_expected_version: (input.expectedVersion ?? null) as number,
    p_display_name: input.displayName as string,
    p_age_group: input.ageGroup,
    p_request_id: requestId,
  });
  if (error) {
    const mapped = mapRpcError(error);
    if (mapped.code === 'INTERNAL_ERROR')
      log('error', 'save_family_member_failed', { requestId, sqlstate: error.code });
    const message =
      error.message === 'version_conflict'
        ? 'This family member was changed elsewhere. Reload and try again.'
        : sentence(mapped.message);
    return jsonError(
      req,
      requestId,
      mapped.code,
      message,
      mapped.field ? [{ field: mapped.field, message }] : undefined,
    );
  }
  log('info', 'save_family_member', { requestId, action: input.memberId ? 'update' : 'create' });
  return jsonOk(req, requestId, saveFamilyMemberDataSchema.parse(data));
});
