'use server';

import {
  CHECKOUT_SETTINGS,
  cancelOrderSchema,
  checkoutSettingUpdateSchema,
  decideCancellationSchema,
  formatInr,
  parseCheckoutSetting,
  refundRequestSchema,
  resolvePaymentExceptionSchema,
} from '@samkrushi/shared';
import { revalidatePath } from 'next/cache';
import { requireCapability } from '@/lib/auth/session';
import {
  type ActionResult,
  currentRequestId,
  failure,
  rpcFailure,
  validationFailure,
} from '@/lib/server/actions';
import { callCreateRefund, REFUND_MESSAGES } from '@/lib/server/refunds';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Orders, payments, refunds and checkout settings (ADR-0014). Each action
 * re-validates with the shared contracts; the database re-checks roles and
 * state. Provider calls (refunds) run in the create-refund Edge Function with
 * the staff member's own JWT — the Razorpay secret never reaches this app.
 */
function refresh(orderId?: string) {
  revalidatePath('/orders', 'layout');
  revalidatePath('/payment-exceptions');
  if (orderId) revalidatePath(`/orders/${orderId}`);
}

export async function cancelOrder(
  input: unknown,
): Promise<ActionResult<{ refundStatus: string | null }>> {
  await requireCapability('manageOrders');
  const parsed = cancelOrderSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_cancel_order', {
    p_order_id: parsed.data.orderId,
    p_reason: parsed.data.reason,
    p_expected_version: parsed.data.expectedVersion,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error);
  const { refundId, walletPaise = 0 } = data as { refundId: string | null; walletPaise?: number };
  let refundStatus: string | null = null;
  if (refundId) {
    const submitted = await callCreateRefund({ refundId });
    refundStatus = submitted.ok ? (submitted.data.status ?? 'requested') : 'requested';
  }
  refresh(parsed.data.orderId);
  return {
    ok: true,
    data: { refundStatus },
    message: `Order cancelled.${walletNote(walletPaise)} ${
      refundId ? (REFUND_MESSAGES[refundStatus ?? 'requested'] ?? '') : 'Stock and slot released.'
    }`,
  };
}

/** " ₹30.00 back to the customer's wallet." when an order's wallet part came back (decision 106). */
function walletNote(walletPaise: number): string {
  return walletPaise > 0 ? ` ${formatInr(walletPaise)} back to the customer's wallet.` : '';
}

/** Customer cancellation request (decision 42): approve cancels + refunds; reject keeps the order. */
export async function decideCancellationRequest(
  input: unknown,
  orderId: string,
): Promise<ActionResult<{ refundStatus: string | null }>> {
  await requireCapability('manageOrders');
  const parsed = decideCancellationSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_decide_cancellation_request', {
    p_cancellation_id: parsed.data.cancellationId,
    p_decision: parsed.data.decision,
    p_note: parsed.data.note,
    p_expected_version: parsed.data.expectedVersion,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error, 'note');
  const { refundId, walletPaise = 0 } = data as { refundId: string | null; walletPaise?: number };
  let refundStatus: string | null = null;
  if (refundId) {
    const submitted = await callCreateRefund({ refundId });
    refundStatus = submitted.ok ? (submitted.data.status ?? 'requested') : 'requested';
  }
  refresh(orderId);
  revalidatePath('/orders/cancellations');
  return {
    ok: true,
    data: { refundStatus },
    message:
      parsed.data.decision === 'reject'
        ? 'Request rejected. The customer sees your note.'
        : `Order cancelled.${walletNote(walletPaise)} ${refundId ? (REFUND_MESSAGES[refundStatus ?? 'requested'] ?? '') : 'Stock and slot released.'}`,
  };
}

/**
 * A refund of an order paid partly from the wallet goes to the card or UPI first and the rest
 * back to the wallet at once (decision 106); the message says where the money went.
 */
export async function requestRefund(
  input: unknown,
): Promise<ActionResult<{ status: string | null }>> {
  await requireCapability('managePayments');
  const parsed = refundRequestSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const result = await callCreateRefund(parsed.data);
  if (!result.ok) return result;
  refresh(parsed.data.orderId);
  const { status, walletPaise } = result.data;
  return {
    ok: true,
    data: { status },
    message: [
      walletPaise > 0 ? `${formatInr(walletPaise)} back to the customer's wallet.` : null,
      status ? REFUND_MESSAGES[status] : null,
    ]
      .filter(Boolean)
      .join(' '),
  };
}

export async function retryRefund(
  refundId: string,
  orderId: string,
): Promise<ActionResult<{ status: string | null }>> {
  await requireCapability('managePayments');
  const result = await callCreateRefund({ refundId });
  if (!result.ok) return result;
  refresh(orderId);
  return {
    ok: true,
    data: { status: result.data.status },
    message: REFUND_MESSAGES[result.data.status ?? 'requested'],
  };
}

export async function resolvePaymentException(input: unknown): Promise<ActionResult> {
  await requireCapability('managePayments');
  const parsed = resolvePaymentExceptionSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_resolve_payment_exception', {
    p_exception_id: parsed.data.exceptionId,
    p_action: parsed.data.action,
    p_note: parsed.data.note,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error);
  const refundId = (data as { refundId: string | null }).refundId;
  let message = 'Exception resolved.';
  if (refundId) {
    const submitted = await callCreateRefund({ refundId });
    message = `Exception resolved. ${submitted.ok ? (REFUND_MESSAGES[submitted.data.status ?? 'requested'] ?? '') : 'The refund stays requested and is retried automatically.'}`;
  } else if (parsed.data.action === 're_reserve') {
    message = 'Stock and slot re-reserved; the order is confirmed again.';
  }
  refresh();
  return { ok: true, data: undefined, message };
}

export async function updateCheckoutSetting(input: unknown): Promise<ActionResult> {
  await requireCapability('manageCheckoutSettings');
  const parsed = checkoutSettingUpdateSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const value = parseCheckoutSetting(parsed.data.key, parsed.data.value);
  if (!value.ok) {
    return failure('VALIDATION_ERROR', value.message, {
      fieldErrors: [{ field: 'value', message: value.message }],
    });
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_update_checkout_setting', {
    p_key: parsed.data.key,
    p_value: value.value as never,
    // null = the setting does not exist yet (the RPC inserts it).
    p_expected_version: parsed.data.expectedVersion as number,
    p_reason: parsed.data.reason,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error, 'value');
  revalidatePath('/settings/checkout');
  return {
    ok: true,
    data: undefined,
    message: `${CHECKOUT_SETTINGS[parsed.data.key].label} saved.`,
  };
}
