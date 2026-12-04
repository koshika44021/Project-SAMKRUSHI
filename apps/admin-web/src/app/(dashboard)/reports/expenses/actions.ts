'use server';

import { recordExpenseSchema } from '@samkrushi/shared';
import { revalidatePath } from 'next/cache';
import { requireCapability } from '@/lib/auth/session';
import {
  type ActionResult,
  currentRequestId,
  rpcFailure,
  validationFailure,
} from '@/lib/server/actions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Daily expense totals by category (decision 54): finance_admin and super_admin. */
export async function recordExpense(input: unknown): Promise<ActionResult> {
  await requireCapability('manageExpenses');
  const parsed = recordExpenseSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_record_expense', {
    p_date: parsed.data.date,
    p_category: parsed.data.category,
    p_amount_paise: parsed.data.amountPaise,
    p_note: parsed.data.note,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error);
  revalidatePath('/reports/expenses');
  revalidatePath('/reports');
  return {
    ok: true,
    data: undefined,
    message: parsed.data.amountPaise < 0 ? 'Correction recorded.' : 'Expense recorded.',
  };
}
