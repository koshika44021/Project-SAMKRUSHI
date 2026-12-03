import 'server-only';
import { type RiderDelivery, riderDeliverySchema } from '@samkrushi/shared';
import { z } from 'zod';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** The signed-in rider's own deliveries (active + finished in the last hours). */
export async function riderDeliveries(): Promise<RiderDelivery[] | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('rider_deliveries');
  if (error) return null;
  const parsed = z.array(riderDeliverySchema).safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** "Divya S." from "Divya Sharma" (design 14). */
export const shortName = (name: string) => {
  const [first = '', ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]?.toUpperCase()}.` : first;
};
