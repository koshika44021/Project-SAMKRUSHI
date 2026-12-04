import {
  requestAccountDeletionDataSchema,
  requestAccountDeletionSchema,
  toFieldErrors,
} from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { rateLimitBy } from '../_shared/checkout.ts';
import { customerClient, mapRpcError, readJson } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';

/**
 * POST /functions/v1/request-account-deletion — signed-in customer
 * (decision 46). Body: { reason? }. The session must come from a phone OTP
 * verified in the last 10 minutes (checked in the database from the JWT
 * `amr`); otherwise 401 asks the app to re-verify. Returns `blocked` with
 * the reasons while an order is active or a refund is pending. Also used by
 * the public /delete-account page.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller)
    return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to delete your account.');
  const body = requestAccountDeletionSchema.safeParse((await readJson(req)) ?? {});
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Keep the reason under 300 characters.',
      toFieldErrors(body.error),
    );
  }
  const limited = await rateLimitBy(
    req,
    requestId,
    serviceClient(),
    'rate_limit.support',
    'accountDeletion',
    caller.userId,
  );
  if (limited) return limited;

  const { data, error } = await caller.client.rpc('customer_request_account_deletion', {
    p_reason: body.data.reason ?? null,
    p_request_id: requestId,
  });
  if (error) {
    if (error.details === 'reauth') {
      return jsonError(
        req,
        requestId,
        'UNAUTHENTICATED',
        'Verify your phone number again to continue.',
      );
    }
    const mapped = mapRpcError(error);
    return jsonError(req, requestId, mapped.code, mapped.message);
  }
  const result = requestAccountDeletionDataSchema.parse(data);
  log('info', 'account_deletion_request', { requestId, outcome: result.outcome });
  return jsonOk(req, requestId, result);
});
