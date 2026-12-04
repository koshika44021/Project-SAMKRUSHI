'use server';

import { closeCodDaySchema, recordCodDepositSchema } from '@samkrushi/shared';
import { revalidatePath } from 'next/cache';
import { requireCapability } from '@/lib/auth/session';
import {
  type ActionResult,
  currentRequestId,
  rpcFailure,
  validationFailure,
} from '@/lib/server/actions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** COD cash handed in by riders (decision 47): finance_admin and super_admin. */
export async function recordCodDeposit(input: unknown): Promise<ActionResult> {
  await requireCapability('manageCod');
  const parsed = recordCodDepositSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_record_cod_deposit', {
    p_rider_user_id: parsed.data.riderUserId,
    p_date: parsed.data.date,
    p_amount_paise: parsed.data.amountPaise,
    p_note: parsed.data.note,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error);
  revalidatePath('/cod');
  return { ok: true, data: undefined, message: 'Deposit recorded.' };
}

export async function closeCodDay(input: unknown): Promise<ActionResult> {
  await requireCapability('manageCod');
  const parsed = closeCodDaySchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_close_cod_day', {
    p_rider_user_id: parsed.data.riderUserId,
    p_date: parsed.data.date,
    p_reason: parsed.data.reason,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error, 'reason');
  revalidatePath('/cod');
  return { ok: true, data: undefined, message: 'Day closed.' };
}
