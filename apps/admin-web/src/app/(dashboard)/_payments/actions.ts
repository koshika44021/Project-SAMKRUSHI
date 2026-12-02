'use server';

import {
  apiErrorSchema,
  CHECKOUT_SETTINGS,
  cancelOrderSchema,
  checkoutSettingUpdateSchema,
  createRefundDataSchema,
  parseCheckoutSetting,
  refundRequestSchema,
  resolvePaymentExceptionSchema,
} from '@samkrushi/shared';
import { revalidatePath } from 'next/cache';
import { requireCapability } from '@/lib/auth/session';
import { publicEnv } from '@/lib/env';
import {
  type ActionResult,
  currentRequestId,
  failure,
  rpcFailure,
  validationFailure,
} from '@/lib/server/actions';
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

function functionsUrl(): string {
  return (
    process.env.SUPABASE_FUNCTIONS_URL ?? `${publicEnv().NEXT_PUBLIC_SUPABASE_URL}/functions/v1`
  ).replace(/\/$/, '');
}

/** Calls create-refund as the signed-in staff member. */
async function callCreateRefund(
  body: unknown,
): Promise<ActionResult<{ refundId: string; status: string }>> {
  const supabase = await createSupabaseServerClient();
  const { data: auth } = await supabase.auth.getSession();
  const token = auth.session?.access_token;
  if (!token) return failure('UNAUTHENTICATED', 'Sign in again.');
  let response: Response;
  try {
    response = await fetch(`${functionsUrl()}/create-refund`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: publicEnv().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
        'x-request-id': await currentRequestId(),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return failure(
      'SERVICE_UNAVAILABLE',
      'The refund service could not be reached. The refund stays requested and is retried automatically.',
    );
  }
  const json = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(json);
    return failure(
      parsed.success ? parsed.data.error.code : 'INTERNAL_ERROR',
      parsed.success ? parsed.data.error.message : 'The refund could not be submitted.',
    );
  }
  const data = createRefundDataSchema.safeParse((json as { data?: unknown } | null)?.data);
  if (!data.success)
    return failure('INTERNAL_ERROR', 'Unexpected response from the refund service.');
  return { ok: true, data: data.data };
}

const REFUND_MESSAGES: Record<string, string> = {
  pending: 'Refund submitted to Razorpay. It completes when Razorpay confirms it.',
  processed: 'Refund completed.',
  manual_review:
    'Razorpay did not confirm the outcome. Check the Razorpay dashboard before retrying.',
  failed: 'Razorpay rejected the refund.',
  requested: 'Refund requested.',
};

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
  const refundId = (data as { refundId: string | null }).refundId;
  let refundStatus: string | null = null;
  if (refundId) {
    const submitted = await callCreateRefund({ refundId });
    refundStatus = submitted.ok ? submitted.data.status : 'requested';
  }
  refresh(parsed.data.orderId);
  return {
    ok: true,
    data: { refundStatus },
    message: refundId
      ? `Order cancelled. ${REFUND_MESSAGES[refundStatus ?? 'requested'] ?? ''}`
      : 'Order cancelled. Stock and slot released.',
  };
}

export async function requestRefund(input: unknown): Promise<ActionResult<{ status: string }>> {
  await requireCapability('managePayments');
  const parsed = refundRequestSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const result = await callCreateRefund(parsed.data);
  if (!result.ok) return result;
  refresh(parsed.data.orderId);
  return {
    ok: true,
    data: { status: result.data.status },
    message: REFUND_MESSAGES[result.data.status],
  };
}

export async function retryRefund(
  refundId: string,
  orderId: string,
): Promise<ActionResult<{ status: string }>> {
  await requireCapability('managePayments');
  const result = await callCreateRefund({ refundId });
  if (!result.ok) return result;
  refresh(orderId);
  return {
    ok: true,
    data: { status: result.data.status },
    message: REFUND_MESSAGES[result.data.status],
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
    message = `Exception resolved. ${submitted.ok ? (REFUND_MESSAGES[submitted.data.status] ?? '') : 'The refund stays requested and is retried automatically.'}`;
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
