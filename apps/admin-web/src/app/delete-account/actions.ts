'use server';

import {
  apiErrorSchema,
  apiSuccessSchema,
  type RequestAccountDeletionData,
  requestAccountDeletionDataSchema,
} from '@samkrushi/shared';
import { publicEnv } from '@/lib/env';
import { type ActionResult, currentRequestId, failure } from '@/lib/server/actions';

/**
 * Public /delete-account (master §13.8): the customer's own short-lived
 * session from a phone OTP on the page is forwarded to the
 * request-account-deletion Edge Function, which re-checks the OTP age, the
 * customer role and the blockers. No staff session is involved.
 */
export async function submitDeletionRequest(
  accessToken: string,
  reason: string,
): Promise<ActionResult<RequestAccountDeletionData>> {
  if (!/^[A-Za-z0-9._-]{20,4096}$/.test(accessToken))
    return failure('UNAUTHENTICATED', 'Verify your phone number first.');
  const base = (
    process.env.SUPABASE_FUNCTIONS_URL ?? `${publicEnv().NEXT_PUBLIC_SUPABASE_URL}/functions/v1`
  ).replace(/\/$/, '');
  let response: Response;
  try {
    response = await fetch(`${base}/request-account-deletion`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: publicEnv().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
        'x-request-id': await currentRequestId(),
      },
      body: JSON.stringify(reason.trim() ? { reason: reason.trim().slice(0, 300) } : {}),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return failure('SERVICE_UNAVAILABLE', 'The request could not be sent. Try again in a moment.');
  }
  const json = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(json);
    return failure(
      parsed.success ? parsed.data.error.code : 'INTERNAL_ERROR',
      parsed.success ? parsed.data.error.message : 'The request could not be sent.',
    );
  }
  const data = apiSuccessSchema(requestAccountDeletionDataSchema).safeParse(json);
  if (!data.success) return failure('INTERNAL_ERROR', 'Unexpected response. Try again.');
  return { ok: true, data: data.data.data };
}
