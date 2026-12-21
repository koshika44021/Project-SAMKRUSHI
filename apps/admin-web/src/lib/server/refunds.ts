import 'server-only';
import { apiErrorSchema, createRefundDataSchema } from '@samkrushi/shared';
import { publicEnv } from '@/lib/env';
import { type ActionResult, currentRequestId, failure } from '@/lib/server/actions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Submits a refund through the create-refund Edge Function as the signed-in
 * staff member (ADR-0014). The Razorpay secret never reaches admin-web.
 */
function functionsUrl(): string {
  return (
    process.env.SUPABASE_FUNCTIONS_URL ?? `${publicEnv().NEXT_PUBLIC_SUPABASE_URL}/functions/v1`
  ).replace(/\/$/, '');
}

/**
 * Calls create-refund as the signed-in staff member. `refundId` and `status` are the Razorpay
 * part; when a new refund went only to the customer's wallet they are null (decision 106).
 */
export async function callCreateRefund(
  body: unknown,
): Promise<ActionResult<{ refundId: string | null; status: string | null; walletPaise: number }>> {
  const supabase = await createSupabaseServerClient();
  const { data: auth } = await supabase.auth.getSession();
  const token = auth.session?.access_token;
  if (!token) return failure('UNAUTHENTICATED', 'Sign in again.');
  let response: Response;
  try {
    response = await fetch(`${functionsUrl()}/create-refund`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: publicEnv().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
        'x-request-id': await currentRequestId(),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return failure(
      'SERVICE_UNAVAILABLE',
      'The refund service could not be reached. The refund stays requested and is retried automatically.',
    );
  }
  const json = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(json);
    return failure(
      parsed.success ? parsed.data.error.code : 'INTERNAL_ERROR',
      parsed.success ? parsed.data.error.message : 'The refund could not be submitted.',
    );
  }
  const data = createRefundDataSchema.safeParse((json as { data?: unknown } | null)?.data);
  if (!data.success)
    return failure('INTERNAL_ERROR', 'Unexpected response from the refund service.');
  return { ok: true, data: data.data };
}

export const REFUND_MESSAGES: Record<string, string> = {
  pending: 'Refund submitted to Razorpay. It completes when Razorpay confirms it.',
  processed: 'Refund completed.',
  manual_review:
    'Razorpay did not confirm the outcome. Check the Razorpay dashboard before retrying.',
  failed: 'Razorpay rejected the refund.',
  requested: 'Refund requested.',
};
