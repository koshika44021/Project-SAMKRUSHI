import {
  registerPushTokenDataSchema,
  registerPushTokenSchema,
  toFieldErrors,
} from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { rateLimitBy } from '../_shared/checkout.ts';
import { customerClient, mapRpcError, readJson } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';

/**
 * POST /functions/v1/register-push-token — signed-in customer (ADR-0017,
 * ANDROID §6.3). Body: { token, platform }. Called after sign-in and on
 * token refresh; a token moves to the account that registered it last.
 * The token is never logged.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to get order updates.');
  const body = registerPushTokenSchema.safeParse(await readJson(req));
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
    'register',
    caller.userId,
  );
  if (limited) return limited;

  const { data, error } = await caller.client.rpc('customer_register_push_token', {
    p_token: body.data.token,
    p_platform: body.data.platform,
  });
  if (error) {
    const mapped = mapRpcError(error);
    return jsonError(req, requestId, mapped.code, mapped.message);
  }
  log('info', 'push_token_registered', { requestId, platform: body.data.platform });
  return jsonOk(req, requestId, registerPushTokenDataSchema.parse(data));
});
