'use server';

import { reasonSchema, storeDisplayNameSchema, supportContactsSchema } from '@samkrushi/shared';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireCapability } from '@/lib/auth/session';
import {
  type ActionResult,
  currentRequestId,
  rpcFailure,
  validationFailure,
} from '@/lib/server/actions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

// null = the setting doesn't exist yet (the RPC creates it).
const expectedVersion = z.coerce.number().int().min(1).nullable();

const storeNameInput = z.object({
  name: storeDisplayNameSchema,
  expectedVersion,
  reason: reasonSchema,
});

const supportContactsInput = supportContactsSchema.extend({
  expectedVersion,
  reason: reasonSchema,
});

async function save(
  key: 'store.display_name' | 'support.contacts',
  value: string | Record<string, string>,
  version: number | null,
  reason: string,
  field: string,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_update_checkout_setting', {
    p_key: key,
    p_value: value,
    p_expected_version: version as number,
    p_reason: reason,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error, field);
  revalidatePath('/settings/store');
  return { ok: true, data: undefined };
}

/** Store name (ADR-0018 §8): super_admin; audited with the reason. */
export async function saveStoreName(input: unknown): Promise<ActionResult> {
  await requireCapability('manageCheckoutSettings');
  const parsed = storeNameInput.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const result = await save(
    'store.display_name',
    parsed.data.name,
    parsed.data.expectedVersion,
    parsed.data.reason,
    'name',
  );
  return result.ok ? { ...result, message: 'Store name saved.' } : result;
}

/** Support contacts (ADR-0018 §8): super_admin; audited with the reason. */
export async function saveSupportContacts(input: unknown): Promise<ActionResult> {
  await requireCapability('manageCheckoutSettings');
  const parsed = supportContactsInput.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const { phone, email, hours } = parsed.data;
  const result = await save(
    'support.contacts',
    { phone, email, hours },
    parsed.data.expectedVersion,
    parsed.data.reason,
    'phone',
  );
  return result.ok ? { ...result, message: 'Support contacts saved.' } : result;
}
