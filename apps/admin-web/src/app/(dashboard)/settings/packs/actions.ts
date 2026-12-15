'use server';

import {
  nutritionTargetUpdateSchema,
  packReminderUpdateSchema,
  packSuggestionsUpdateSchema,
  packTypeUpdateSchema,
} from '@samkrushi/shared';
import { revalidatePath } from 'next/cache';
import { requireCapability } from '@/lib/auth/session';
import {
  type ActionResult,
  currentRequestId,
  rpcFailure,
  validationFailure,
} from '@/lib/server/actions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Field the database names in its validation errors → the form field. */
const DB_FIELDS: Record<string, string> = {
  isVisible: 'isVisible',
  isDefault: 'isDefault',
  vegetablesG: 'vegetablesG',
  fruitG: 'fruitG',
  milkMl: 'milkMl',
  value: 'reason',
};
const fieldOf = (details: unknown, fallback?: string) =>
  (typeof details === 'string' ? DB_FIELDS[details] : undefined) ?? fallback;

/**
 * Default, "Shown in the app" and suggestions of one pack type (ADR-0021 §2;
 * design m2-admin 28): super_admin and operations, with a reason. The database
 * keeps exactly one default, always shown, and audits the change.
 */
export async function savePackType(input: unknown): Promise<ActionResult> {
  await requireCapability('managePackSettings');
  const parsed = packTypeUpdateSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const v = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_update_day_pack_type', {
    p_code: v.code,
    p_expected_version: v.expectedVersion,
    p_is_visible: v.isVisible,
    p_is_default: v.isDefault,
    p_suggestions_enabled: v.suggestionsEnabled,
    p_reason: v.reason,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error, fieldOf(error.details));
  revalidatePath('/settings/packs');
  return { ok: true, data: undefined, message: 'Pack type saved.' };
}

/** The coverage meter, "Fill my pack" and the groups they count (ADR-0021 §7). */
export async function savePackSuggestions(input: unknown): Promise<ActionResult> {
  await requireCapability('managePackSettings');
  const parsed = packSuggestionsUpdateSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const { expectedVersion, reason, ...value } = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_update_pack_setting', {
    p_key: 'packs.suggestions',
    p_value: value,
    p_expected_version: expectedVersion,
    p_reason: reason,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error, fieldOf(error.details));
  revalidatePath('/settings/packs');
  return { ok: true, data: undefined, message: 'Suggestions saved.' };
}

/** The pack reminder's send time and text (ADR-0021 §8; decisions 83, 102). */
export async function savePackReminder(input: unknown): Promise<ActionResult> {
  await requireCapability('managePackSettings');
  const parsed = packReminderUpdateSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const { expectedVersion, reason, ...value } = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_update_pack_setting', {
    p_key: 'packs.reminder',
    p_value: value,
    p_expected_version: expectedVersion,
    p_reason: reason,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error, fieldOf(error.details));
  revalidatePath('/settings/packs');
  return { ok: true, data: undefined, message: 'Pack reminder saved.' };
}

/** One age group's daily amounts (ADR-0021 §7; design m2-admin 29). */
export async function saveNutritionTarget(input: unknown): Promise<ActionResult> {
  await requireCapability('managePackSettings');
  const parsed = nutritionTargetUpdateSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const v = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_update_nutrition_target', {
    p_age_group: v.ageGroup,
    p_expected_version: v.expectedVersion,
    p_vegetables_g: v.vegetablesG,
    p_fruit_g: v.fruitG,
    p_milk_ml: v.milkMl,
    p_reason: v.reason,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error, fieldOf(error.details));
  revalidatePath('/settings/nutrition');
  return { ok: true, data: undefined, message: 'Daily amounts saved.' };
}
