'use server';

import { walletAdjustmentSchema } from '@samkrushi/shared';
import { revalidatePath } from 'next/cache';
import { requireCapability } from '@/lib/auth/session';
import {
  type ActionResult,
  currentRequestId,
  rpcFailure,
  validationFailure,
} from '@/lib/server/actions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Add a credit or record a payout made outside the app (ADR-0022 §6; design m2-admin 23;
 * decisions 80–81). finance_admin and super_admin, with a reason; the database refuses a
 * payout above the balance and a wallet that changed since the page showed it.
 */
export async function adjustWallet(
  input: unknown,
): Promise<ActionResult<{ balancePaise: number }>> {
  await requireCapability('managePayments');
  const parsed = walletAdjustmentSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const v = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_adjust_wallet', {
    p_user_id: v.userId,
    p_kind: v.kind,
    p_amount_paise: v.amountPaise,
    p_expected_version: v.expectedVersion,
    p_reason: v.reason,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error);
  revalidatePath('/payments/wallets');
  revalidatePath(`/customers/${v.userId}`);
  const balance = (data as { balancePaise?: unknown } | null)?.balancePaise;
  return {
    ok: true,
    data: { balancePaise: typeof balance === 'number' ? balance : 0 },
    message: v.kind === 'credit' ? 'Credit added.' : 'Payout recorded.',
  };
}
