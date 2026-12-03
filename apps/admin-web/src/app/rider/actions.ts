'use server';

import { RIDER_CONFIRM_MESSAGES, riderConfirmSchema, riderFailSchema } from '@samkrushi/shared';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireCapability } from '@/lib/auth/session';
import {
  type ActionResult,
  currentRequestId,
  failure,
  rpcFailure,
  validationFailure,
} from '@/lib/server/actions';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Rider actions (ADR-0015). RPCs run with the rider's own JWT and act on
 * their own assignments only. Code confirmations are rate-limited
 * (`rate_limit.delivery.otpConfirm`) on top of the per-code attempt lockout.
 */
function refresh(assignmentId: string) {
  revalidatePath('/rider');
  revalidatePath(`/rider/${assignmentId}`);
}

export async function markOutForDelivery(assignmentId: string): Promise<ActionResult> {
  await requireCapability('rider');
  if (!z.uuid().safeParse(assignmentId).success)
    return failure('VALIDATION_ERROR', 'Invalid delivery.');
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('rider_mark_out_for_delivery', {
    p_assignment_id: assignmentId,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error);
  refresh(assignmentId);
  return { ok: true, data: undefined, message: 'On the way.' };
}

async function confirmRateLimited(userId: string): Promise<boolean> {
  const admin = createSupabaseAdminClient();
  const { data: row } = await admin
    .from('app_settings')
    .select('value')
    .eq('key', 'rate_limit.delivery')
    .maybeSingle();
  const entry = (row?.value as { otpConfirm?: { limit?: number; windowSeconds?: number } } | null)
    ?.otpConfirm;
  if (!entry?.limit || !entry.windowSeconds) return true; // fail closed when not configured
  const { data } = await admin.rpc('consume_rate_limit', {
    p_bucket: 'delivery.otp_confirm',
    p_key: userId,
    p_limit: entry.limit,
    p_window_seconds: entry.windowSeconds,
  });
  const result = (Array.isArray(data) ? data[0] : data) as { allowed: boolean } | undefined;
  return !result?.allowed;
}

export async function confirmDelivery(input: unknown): Promise<ActionResult> {
  const session = await requireCapability('rider');
  const parsed = riderConfirmSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  if (await confirmRateLimited(session.userId)) {
    return failure('RATE_LIMITED', 'Too many attempts. Wait a minute and try again.');
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('rider_confirm_delivery', {
    p_assignment_id: parsed.data.assignmentId,
    p_code: parsed.data.code,
    ...(parsed.data.codCollectedPaise !== null
      ? { p_cod_collected_paise: parsed.data.codCollectedPaise }
      : {}),
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error);
  const result = data as { result: string; attemptsLeft?: number };
  if (result.result !== 'delivered') {
    const base = RIDER_CONFIRM_MESSAGES[result.result] ?? 'The delivery could not be confirmed.';
    const left =
      result.result === 'wrong_code' && result.attemptsLeft !== undefined
        ? ` ${result.attemptsLeft} tries left.`
        : '';
    refresh(parsed.data.assignmentId);
    return failure('UNPROCESSABLE', `${base}${left}`, {
      fieldErrors: [{ field: 'code', message: `${base}${left}` }],
    });
  }
  refresh(parsed.data.assignmentId);
  return { ok: true, data: undefined, message: 'Delivered.' };
}

export async function markFailed(input: unknown): Promise<ActionResult> {
  await requireCapability('rider');
  const parsed = riderFailSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('rider_mark_failed', {
    p_assignment_id: parsed.data.assignmentId,
    p_reason: parsed.data.reason,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error, 'reason');
  refresh(parsed.data.assignmentId);
  return { ok: true, data: undefined, message: 'Marked as not delivered.' };
}
