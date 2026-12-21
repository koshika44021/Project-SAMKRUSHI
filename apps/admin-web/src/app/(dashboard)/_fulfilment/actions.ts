'use server';

import {
  assignDeliverySchema,
  formatInr,
  packOrderSchema,
  returnOrderSchema,
  startPickingSchema,
} from '@samkrushi/shared';
import { revalidatePath } from 'next/cache';
import { requireCapability } from '@/lib/auth/session';
import {
  type ActionResult,
  currentRequestId,
  rpcFailure,
  validationFailure,
} from '@/lib/server/actions';
import { callCreateRefund, REFUND_MESSAGES } from '@/lib/server/refunds';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Picking, packing and dispatch (ADR-0015). Each action re-validates with the
 * shared contracts and calls one SECURITY DEFINER RPC, which re-checks roles,
 * versions and state. Policy refunds (short pack, return) are submitted right
 * away; if that fails, reconciliation submits them.
 */
function refresh(orderId?: string) {
  for (const path of ['/picking', '/dispatch', '/orders']) revalidatePath(path, 'layout');
  if (orderId) revalidatePath(`/orders/${orderId}`);
}

async function submitPolicyRefund(refundId: string | null): Promise<string> {
  if (!refundId) return '';
  const submitted = await callCreateRefund({ refundId });
  return ` ${submitted.ok ? (REFUND_MESSAGES[submitted.data.status ?? 'requested'] ?? '') : 'The refund is retried automatically.'}`;
}

export async function startPicking(input: unknown): Promise<ActionResult> {
  await requireCapability('managePicking');
  const parsed = startPickingSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_start_picking', {
    p_order_id: parsed.data.orderId,
    p_expected_version: parsed.data.expectedVersion,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error);
  refresh(parsed.data.orderId);
  return { ok: true, data: undefined, message: 'Picking started.' };
}

export async function packOrder(input: unknown): Promise<ActionResult> {
  await requireCapability('managePicking');
  const parsed = packOrderSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_pack_order', {
    p_order_id: parsed.data.orderId,
    p_lines: parsed.data.lines,
    p_expected_version: parsed.data.expectedVersion,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error);
  const result = data as { shortfallPaise: number; refundId: string | null };
  const note =
    result.shortfallPaise > 0
      ? ` Missing items worth ${formatInr(result.shortfallPaise)} were removed.${await submitPolicyRefund(result.refundId)}`
      : '';
  refresh(parsed.data.orderId);
  return { ok: true, data: undefined, message: `Order packed. Stock updated.${note}` };
}

export async function assignDelivery(input: unknown): Promise<ActionResult> {
  await requireCapability('manageDispatch');
  const parsed = assignDeliverySchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_assign_delivery', {
    p_order_id: parsed.data.orderId,
    p_rider_user_id: parsed.data.riderUserId,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error, 'riderUserId');
  refresh(parsed.data.orderId);
  return { ok: true, data: undefined, message: 'Rider assigned.' };
}

export async function returnOrder(input: unknown): Promise<ActionResult> {
  await requireCapability('manageDispatch');
  const parsed = returnOrderSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_return_order', {
    p_order_id: parsed.data.orderId,
    p_reason: parsed.data.reason,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error);
  const refundId = (data as { refundId: string | null }).refundId;
  const note = await submitPolicyRefund(refundId);
  refresh(parsed.data.orderId);
  return {
    ok: true,
    data: undefined,
    message: `Order returned; stock is back in inventory.${note}`,
  };
}
