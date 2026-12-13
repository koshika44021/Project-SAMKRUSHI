'use server';

import { deliverySlotSaveSchema } from '@samkrushi/shared';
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
  slotDate: 'slotDate',
  startsAt: 'startsAt',
  endsAt: 'endsAt',
  cutoffAt: 'cutoffTime',
  capacity: 'capacity',
  status: 'status',
  zoneId: 'slotDate',
  reason: 'reason',
};

/**
 * Creates or changes a delivery slot (ADR-0018 §8): super_admin and operations, with a
 * reason and the row version. The database applies the slot rules and audits the change.
 */
export async function saveDeliverySlot(input: unknown): Promise<ActionResult<{ id: string }>> {
  await requireCapability('manageDeliverySettings');
  const parsed = deliverySlotSaveSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const v = parsed.data;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_save_delivery_slot', {
    // null creates a slot; the generated types don't model nullable arguments.
    p_slot_id: v.slotId as string,
    p_zone_id: v.zoneId,
    p_slot_date: v.slotDate,
    p_starts_at: v.startsAt,
    p_ends_at: v.endsAt,
    p_cutoff_at: `${v.cutoffDate}T${v.cutoffTime}:00+05:30`,
    p_capacity: v.capacity,
    p_status: v.status,
    p_expected_version: v.expectedVersion as number,
    p_reason: v.reason,
    p_request_id: await currentRequestId(),
  });
  if (error) {
    const field = typeof error.details === 'string' ? DB_FIELDS[error.details] : undefined;
    return rpcFailure(error, field);
  }
  revalidatePath('/settings/slots');
  const id = (data as { id?: string } | null)?.id ?? '';
  return {
    ok: true,
    data: { id },
    message: v.slotId ? 'Slot saved.' : 'Slot added.',
  };
}
