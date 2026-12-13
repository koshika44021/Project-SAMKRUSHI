import 'server-only';
import { type Attention, attentionSchema } from '@/lib/server/rpc-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** The caller's notifications (ADR-0018 §6); null when they can't be read. */
export async function loadAttention(): Promise<Attention | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_attention_items');
  if (error) return null;
  const parsed = attentionSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}
