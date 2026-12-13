import 'server-only';
import { type RiderDelivery, riderDeliverySchema, toBusinessDate } from '@samkrushi/shared';
import { z } from 'zod';
import { formatBusinessDay, formatSlotWindow } from '@/lib/format';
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

/** "Today · 6–8 AM" or "Tue, 15 Dec · 6–8 AM" (designs 14 and M2-B) from "06:00-08:00". */
export function deliveryWindowLabel(
  delivery: Pick<RiderDelivery, 'deliveryDate' | 'slot'>,
): string {
  const day =
    delivery.deliveryDate === toBusinessDate(new Date())
      ? 'Today'
      : formatBusinessDay(delivery.deliveryDate);
  const [start, end] = delivery.slot.split('-');
  return start && end ? `${day} · ${formatSlotWindow(start, end)}` : `${day} · ${delivery.slot}`;
}

/** A dialable `tel:` target from the stored phone. */
export const telHref = (phone: string) => `tel:${phone.replace(/[^+\d]/g, '')}`;
