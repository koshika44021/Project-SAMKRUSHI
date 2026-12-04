import { revokePushTokenDataSchema, revokePushTokenSchema, toFieldErrors } from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { rateLimitBy } from '../_shared/checkout.ts';
import { customerClient, mapRpcError, readJson } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';

/**
 * POST /functions/v1/revoke-push-token — signed-in customer (ADR-0017).
 * Body: { token, reason: logout | permission_revoked }. The app calls it
 * before signing out and when notification permission is withdrawn. Only
 * the caller's own token is affected.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in first.');
  const body = revokePushTokenSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'That push token is not valid.',
      toFieldErrors(body.error),
    );
  }
  const limited = await rateLimitBy(
    req,
    requestId,
    serviceClient(),
    'rate_limit.push',
    'revoke',
    caller.userId,
  );
  if (limited) return limited;

  const { data, error } = await caller.client.rpc('customer_revoke_push_token', {
    p_token: body.data.token,
    p_reason: body.data.reason,
  });
  if (error) {
    const mapped = mapRpcError(error);
    return jsonError(req, requestId, mapped.code, mapped.message);
  }
  const result = revokePushTokenDataSchema.parse(data);
  log('info', 'push_token_revoked', {
    requestId,
    reason: body.data.reason,
    revoked: result.revoked,
  });
  return jsonOk(req, requestId, result);
});
