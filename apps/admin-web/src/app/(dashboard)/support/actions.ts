'use server';

import { decideDeletionSchema, staffReplySchema, updateTicketSchema } from '@samkrushi/shared';
import { revalidatePath } from 'next/cache';
import { requireCapability } from '@/lib/auth/session';
import {
  type ActionResult,
  currentRequestId,
  failure,
  rpcFailure,
  validationFailure,
} from '@/lib/server/actions';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Support inbox and account deletion requests (ADR-0016): support_agent and
 * super_admin. The database re-checks roles, versions and transitions.
 */
export async function replyToTicket(input: unknown): Promise<ActionResult> {
  await requireCapability('workSupport');
  const parsed = staffReplySchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_reply_support_ticket', {
    p_ticket_id: parsed.data.ticketId,
    p_body: parsed.data.body,
    p_internal: parsed.data.internal,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error, 'body');
  revalidatePath('/support');
  return {
    ok: true,
    data: undefined,
    message: parsed.data.internal ? 'Internal note added.' : 'Reply sent to the customer.',
  };
}

export async function updateTicket(input: unknown): Promise<ActionResult> {
  await requireCapability('workSupport');
  const parsed = updateTicketSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_update_support_ticket', {
    p_ticket_id: parsed.data.ticketId,
    p_expected_version: parsed.data.expectedVersion,
    ...(parsed.data.status ? { p_status: parsed.data.status } : {}),
    ...(parsed.data.assignee ? { p_assignee: parsed.data.assignee } : {}),
    p_unassign: parsed.data.assignee === null,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error);
  revalidatePath('/support');
  return { ok: true, data: undefined, message: 'Ticket updated.' };
}

/**
 * Approve: the database anonymises the customer (status `processing`), then
 * this server removes their photos and soft-deletes the Auth user (identity
 * scrubbed, sign-in ended, row kept for history), then marks it completed.
 * A failure after anonymisation leaves `processing`; "Finish" retries.
 */
export async function decideDeletion(input: unknown): Promise<ActionResult> {
  await requireCapability('workSupport');
  const parsed = decideDeletionSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_decide_deletion_request', {
    p_deletion_id: parsed.data.deletionId,
    p_decision: parsed.data.decision,
    p_note: parsed.data.note,
    p_expected_version: parsed.data.expectedVersion,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error, 'note');
  revalidatePath('/account-deletions');
  if (parsed.data.decision === 'reject') {
    return { ok: true, data: undefined, message: 'Request rejected. The customer sees your note.' };
  }
  const result = data as { userId: string; storagePaths: string[] };
  return finishDeletion(parsed.data.deletionId, result.userId, result.storagePaths);
}

export async function retryDeletion(deletionId: string): Promise<ActionResult> {
  await requireCapability('workSupport');
  const supabase = await createSupabaseServerClient();
  const { data: row } = await supabase
    .from('account_deletion_requests')
    .select('user_id, status')
    .eq('id', deletionId)
    .maybeSingle();
  if (!row || row.status !== 'processing') {
    return failure('CONFLICT', 'This request is not being processed. Reload the page.');
  }
  const { data: files } = await supabase
    .from('support_attachments')
    .select('storage_path')
    .eq('user_id', row.user_id);
  return finishDeletion(
    deletionId,
    row.user_id,
    (files ?? []).map((f) => f.storage_path),
  );
}

async function finishDeletion(
  deletionId: string,
  userId: string,
  storagePaths: string[],
): Promise<ActionResult> {
  const admin = createSupabaseAdminClient();
  if (storagePaths.length) {
    const removed = await admin.storage.from('support-attachments').remove(storagePaths);
    if (removed.error) {
      return failure(
        'SERVICE_UNAVAILABLE',
        'Personal data was removed, but the photos could not be deleted yet. Use "Finish" to retry.',
      );
    }
  }
  const deleted = await admin.auth.admin.deleteUser(userId, true);
  if (deleted.error && !/not.?found/i.test(deleted.error.message)) {
    return failure(
      'SERVICE_UNAVAILABLE',
      'Personal data was removed, but sign-in could not be closed yet. Use "Finish" to retry.',
    );
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_complete_deletion_request', {
    p_deletion_id: deletionId,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error);
  revalidatePath('/account-deletions');
  return {
    ok: true,
    data: undefined,
    message: 'Account deleted. Order records are kept without personal details.',
  };
}
