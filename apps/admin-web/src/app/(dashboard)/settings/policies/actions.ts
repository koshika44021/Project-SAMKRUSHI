'use server';

import { publishPolicySchema } from '@samkrushi/shared';
import { revalidatePath } from 'next/cache';
import { requireCapability } from '@/lib/auth/session';
import {
  type ActionResult,
  currentRequestId,
  rpcFailure,
  validationFailure,
} from '@/lib/server/actions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Publishes approved policy text as a new version (decision 55): super_admin only. */
export async function publishPolicy(input: unknown): Promise<ActionResult<{ version: number }>> {
  await requireCapability('managePolicies');
  const parsed = publishPolicySchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_publish_policy', {
    p_type: parsed.data.type,
    p_title: parsed.data.title,
    p_body_markdown: parsed.data.bodyMarkdown,
    p_reason: parsed.data.reason,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error, 'bodyMarkdown');
  revalidatePath('/settings/policies');
  const version = (data as { version: number }).version;
  return { ok: true, data: { version }, message: `Version ${version} is published.` };
}
