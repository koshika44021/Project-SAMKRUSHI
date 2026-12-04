import 'server-only';
import { type PublishedPolicy, publishedPolicySchema } from '@samkrushi/shared';
import { z } from 'zod';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

/**
 * Published policy text for the PUBLIC legal pages (decision 55). Read on
 * the server with the service role through a narrow RPC (customers and the
 * public never query the table). Errors fall back to "pending".
 */
export async function publishedPolicies(): Promise<PublishedPolicy[]> {
  const { data, error } = await createSupabaseAdminClient().rpc('service_published_policies');
  if (error) return [];
  const parsed = z.array(publishedPolicySchema).safeParse(data);
  return parsed.success ? parsed.data : [];
}

const contactsSchema = z
  .object({
    phone: z.string().nullable().optional(),
    email: z.string().nullable().optional(),
    hours: z.string().nullable().optional(),
  })
  .loose();

/** Support contacts setting (DEV placeholders until founders provide them, decision 45). */
export async function supportContacts(): Promise<{
  phone?: string | null;
  email?: string | null;
  hours?: string | null;
}> {
  const { data } = await createSupabaseAdminClient()
    .from('app_settings')
    .select('value')
    .eq('key', 'support.contacts')
    .maybeSingle();
  const parsed = contactsSchema.safeParse(data?.value ?? {});
  return parsed.success ? parsed.data : {};
}
