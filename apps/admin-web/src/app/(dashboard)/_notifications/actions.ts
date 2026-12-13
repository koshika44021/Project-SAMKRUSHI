'use server';

import { z } from 'zod';
import { requireStaff } from '@/lib/auth/session';
import { type ActionResult, failure, rpcFailure } from '@/lib/server/actions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** The `asOf` of the list the panel showed (a database timestamp). */
const asOfSchema = z.iso.datetime({ offset: true });

/**
 * Marks the caller's notifications as seen up to the list they were shown (ADR-0018 §6).
 * The database never moves the bookmark past now or backwards.
 */
export async function markNotificationsSeen(asOf: string): Promise<ActionResult<string>> {
  await requireStaff();
  const parsed = asOfSchema.safeParse(asOf);
  if (!parsed.success)
    return failure('VALIDATION_ERROR', 'The notifications list time is invalid.');

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_mark_notifications_seen', {
    p_as_of: parsed.data,
  });
  if (error) return rpcFailure(error);
  return { ok: true, data };
}
