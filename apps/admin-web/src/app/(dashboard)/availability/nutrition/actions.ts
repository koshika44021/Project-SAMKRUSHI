'use server';

import { adminNutritionSaveSchema, NUTRIENTS } from '@samkrushi/shared';
import { revalidatePath } from 'next/cache';
import { requireCapability } from '@/lib/auth/session';
import {
  type ActionResult,
  currentRequestId,
  failure,
  rpcFailure,
  validationFailure,
} from '@/lib/server/actions';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { IFCT_COLUMNS, type IfctFoodOption, ifctOption, type IfctRow } from './ifct';

/** IFCT foods by name, code or local name (ADR-0020 §7), at most eight. */
export async function searchIfctFoods(query: string): Promise<ActionResult<IfctFoodOption[]>> {
  await requireCapability('manageNutrition');
  // PostgREST filter syntax: keep commas, brackets and wildcards out of the pattern.
  const text = String(query ?? '')
    .replace(/[%_,()*\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  if (text.length < 2) return { ok: true, data: [] };
  const supabase = await createSupabaseServerClient();
  const pattern = `%${text}%`;
  const { data, error } = await supabase
    .from('ifct_foods')
    .select(IFCT_COLUMNS)
    .or(`name.ilike.${pattern},code.ilike.${pattern},local_names.ilike.${pattern}`)
    .order('name')
    .limit(8);
  if (error) return rpcFailure(error);
  return { ok: true, data: ((data ?? []) as unknown as IfctRow[]).map(ifctOption) };
}

/** Database detail → drawer field. */
const DB_FIELDS: Record<string, string> = {
  ifctCode: 'ifctCode',
  source: 'source',
  values: 'values',
};

/**
 * The drawer's Save draft and Approve values (ADR-0020 §7): super_admin and operations. Weights
 * first, then the values (a draft), then the approval, each with the reason; the database copies
 * IFCT values, checks label values and audits every step.
 */
export async function saveProductNutrition(
  input: unknown,
): Promise<ActionResult<{ status: 'draft' | 'approved' }>> {
  await requireCapability('manageNutrition');
  const parsed = adminNutritionSaveSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const v = parsed.data;
  const supabase = await createSupabaseServerClient();
  const requestId = await currentRequestId();

  for (const weight of v.weights) {
    const { error } = await supabase.rpc('admin_set_sku_net_weight', {
      p_sku_id: weight.skuId,
      p_expected_version: weight.expectedVersion,
      // null clears the weight; the generated types don't model nullable arguments.
      p_grams: (weight.grams === null ? null : Number(weight.grams)) as number,
      p_reason: v.reason,
      p_request_id: requestId,
    });
    if (error) return rpcFailure(error, `weight-${weight.skuId}`);
  }

  let version = v.expectedVersion;
  if (v.saveValues) {
    const { data, error } = await supabase.rpc('admin_save_product_nutrition', {
      p_product_id: v.productId,
      p_expected_version: version as number,
      p_source: v.source,
      p_ifct_code: (v.source === 'ifct_2017' ? v.ifctCode : null) as string,
      p_values: v.source === 'supplier_label' ? (v.values ?? {}) : null,
      p_reason: v.reason,
      p_request_id: requestId,
    });
    if (error) {
      const detail = typeof error.details === 'string' ? error.details : '';
      return rpcFailure(error, DB_FIELDS[detail] ?? (detail in NUTRIENTS ? detail : undefined));
    }
    version = (data as { version: number }).version;
  }

  if (v.approve) {
    if (version === null)
      return failure('VALIDATION_ERROR', 'Choose the values before approving them.');
    const { error } = await supabase.rpc('admin_approve_product_nutrition', {
      p_product_id: v.productId,
      p_expected_version: version,
      p_reason: v.reason,
      p_request_id: requestId,
    });
    if (error) return rpcFailure(error);
  }

  revalidatePath('/availability/nutrition');
  return {
    ok: true,
    data: { status: v.approve ? 'approved' : 'draft' },
    message: v.approve ? 'Values approved.' : v.saveValues ? 'Draft saved.' : 'Weights saved.',
  };
}
