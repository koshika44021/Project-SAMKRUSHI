import { useMemo } from 'react';
import { dayLabel, slotShort } from '@/lib/format';
import { useLocationStore } from '@/store/location-store';
import { useAppConfig, useDeliverySlots } from './queries';

/**
 * The customer's delivery context for display: date (server business date
 * based), the chosen slot or the first available slot of that date, and the
 * "Tomorrow, 6–8 AM" headline used across the designs. Nothing here is a
 * reservation; the server decides at checkout (Phase 6).
 */
export function useDelivery() {
  const context = useLocationStore((s) => s.context);
  const config = useAppConfig();
  const slots = useDeliverySlots(context?.zoneId ?? null, 7);
  const today = config.data?.serverBusinessDate ?? null;

  return useMemo(() => {
    const date = context?.deliveryDate ?? null;
    const day = slots.data?.days.find((d) => d.date === date);
    const chosen = context?.slot && context.slot.date === date ? context.slot : null;
    const firstAvailable = day?.slots.find((s) => s.state === 'available') ?? null;
    const slot = chosen
      ? { id: chosen.id, startsAt: chosen.startsAt, endsAt: chosen.endsAt }
      : firstAvailable
        ? {
            id: firstAvailable.id,
            startsAt: firstAvailable.startsAt,
            endsAt: firstAvailable.endsAt,
          }
        : null;
    const dayText = date ? dayLabel(date, today) : null;
    const headline = dayText
      ? slot
        ? `${dayText}, ${slotShort(slot.startsAt, slot.endsAt)}`
        : dayText
      : null;
    return { context, date, today, slot, headline, dayText, slots, config };
  }, [context, slots, config, today]);
}
