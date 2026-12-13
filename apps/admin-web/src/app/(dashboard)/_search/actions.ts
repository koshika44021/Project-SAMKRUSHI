'use server';

import { z } from 'zod';
import { requireStaff } from '@/lib/auth/session';
import { type ActionResult, failure, rpcFailure } from '@/lib/server/actions';
import { type AdminSearchResult, adminSearchSchema } from '@/lib/server/rpc-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const querySchema = z.string().trim().max(80);

/**
 * Global search (ADR-0018 §4). The database decides which groups the caller may see and
 * masks phone numbers; this action only validates the text and parses the result.
 */
export async function searchAdmin(query: string): Promise<ActionResult<AdminSearchResult>> {
  await requireStaff();
  const parsedQuery = querySchema.safeParse(query);
  if (!parsedQuery.success) return failure('VALIDATION_ERROR', 'Search for up to 80 characters.');

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_search', { p_query: parsedQuery.data });
  if (error) return rpcFailure(error);
  const parsed = adminSearchSchema.safeParse(data);
  if (!parsed.success) return failure('INTERNAL_ERROR', 'Search results could not be read.');
  return { ok: true, data: parsed.data };
}
