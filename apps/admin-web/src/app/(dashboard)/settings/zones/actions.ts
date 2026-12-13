'use server';

import { deliveriesPausedSchema, zonePinSchema, zoneRenameSchema } from '@samkrushi/shared';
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
 * Service zones, PINs and pausing (ADR-0018 §8): super_admin and operations, each change
 * with a reason. The database checks the rules and audits every change.
 */
function refresh() {
  revalidatePath('/settings/zones');
  revalidatePath('/settings/pause');
  revalidatePath('/settings/slots');
}

export async function renameZone(input: unknown): Promise<ActionResult> {
  await requireCapability('manageDeliverySettings');
  const parsed = zoneRenameSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_rename_zone', {
    p_zone_id: parsed.data.zoneId,
    p_name: parsed.data.name,
    p_expected_version: parsed.data.expectedVersion,
    p_reason: parsed.data.reason,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error, 'name');
  refresh();
  return { ok: true, data: undefined, message: 'Zone renamed.' };
}

export async function addZonePin(input: unknown): Promise<ActionResult> {
  await requireCapability('manageDeliverySettings');
  const parsed = zonePinSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_add_zone_pin', {
    p_zone_id: parsed.data.zoneId,
    p_pin_code: parsed.data.pinCode,
    p_reason: parsed.data.reason,
    p_request_id: await currentRequestId(),
  });
  if (error) {
    const failed = await rpcFailure(error, 'pinCode');
    // A PIN that is already taken is a field problem for the person typing it.
    if (!failed.ok && failed.error.code === 'CONFLICT') {
      return {
        ...failed,
        error: {
          ...failed.error,
          fieldErrors: [{ field: 'pinCode', message: failed.error.message }],
        },
      };
    }
    return failed;
  }
  refresh();
  return { ok: true, data: undefined, message: `PIN ${parsed.data.pinCode} added.` };
}

export async function removeZonePin(input: unknown): Promise<ActionResult> {
  await requireCapability('manageDeliverySettings');
  const parsed = zonePinSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_remove_zone_pin', {
    p_pin_code: parsed.data.pinCode,
    p_reason: parsed.data.reason,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error, 'pinCode');
  refresh();
  return { ok: true, data: undefined, message: `PIN ${parsed.data.pinCode} removed.` };
}

export async function setDeliveriesPaused(
  input: unknown,
): Promise<ActionResult<{ changed: number }>> {
  await requireCapability('manageDeliverySettings');
  const parsed = deliveriesPausedSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_set_deliveries_paused', {
    // null means every zone; the generated types don't model nullable arguments.
    p_zone_id: parsed.data.zoneId as string,
    p_paused: parsed.data.paused,
    p_message: parsed.data.message,
    p_reason: parsed.data.reason,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error, 'message');
  refresh();
  const changed = (data as { changed?: number } | null)?.changed ?? 0;
  return {
    ok: true,
    data: { changed },
    message: parsed.data.paused ? 'Deliveries paused.' : 'Deliveries resumed.',
  };
}
