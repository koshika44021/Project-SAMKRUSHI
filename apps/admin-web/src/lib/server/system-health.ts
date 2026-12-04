import 'server-only';
import { type SystemHealth, systemHealthSchema } from '@samkrushi/shared';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** System health from the database (decision 56); null when it can't be read. */
export async function loadSystemHealth(): Promise<SystemHealth | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_system_health');
  if (error) return null;
  const parsed = systemHealthSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}
