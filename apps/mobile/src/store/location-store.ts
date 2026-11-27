import AsyncStorage from '@react-native-async-storage/async-storage';
import { businessDateSchema, pinCodeSchema, type ServiceabilityData } from '@samkrushi/shared';
import { create } from 'zustand';
import { z } from 'zod';

/**
 * The customer's delivery context: PIN, the zone the SERVER resolved for it,
 * and the chosen delivery date. Cached for convenience only; serviceability
 * is rechecked on launch and again by the server at checkout.
 */
export const LOCATION_STORAGE_KEY = 'samkrushi.location.v1';

const storedSchema = z.object({
  pin: pinCodeSchema,
  zoneId: z.uuid(),
  zoneName: z.string(),
  deliveryDate: businessDateSchema.nullable(),
});
export type DeliveryContext = z.infer<typeof storedSchema>;

interface LocationState {
  context: DeliveryContext | null;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  /** Accepts only a SERVICEABLE server result; anything else clears the context. */
  applyServiceability: (result: ServiceabilityData) => void;
  setDeliveryDate: (date: string | null) => void;
  clear: () => void;
}

export const useLocationStore = create<LocationState>((set, get) => {
  const persist = (context: DeliveryContext | null) => {
    set({ context });
    if (context) void AsyncStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(context));
    else void AsyncStorage.removeItem(LOCATION_STORAGE_KEY);
  };
  return {
    context: null,
    hydrated: false,
    hydrate: async () => {
      if (get().hydrated) return;
      const raw = await AsyncStorage.getItem(LOCATION_STORAGE_KEY).catch(() => null);
      let context: DeliveryContext | null = null;
      try {
        const parsed = storedSchema.safeParse(raw ? JSON.parse(raw) : null);
        context = parsed.success ? parsed.data : null;
      } catch {
        context = null;
      }
      set({ context, hydrated: true });
    },
    applyServiceability: (result) => {
      if (result.result !== 'serviceable' || !result.zone) {
        persist(null);
        return;
      }
      const current = get().context;
      const keepDate =
        current?.zoneId === result.zone.id && current.deliveryDate
          ? result.nextDeliveryDates.includes(current.deliveryDate)
          : false;
      persist({
        pin: result.pin,
        zoneId: result.zone.id,
        zoneName: result.zone.name,
        deliveryDate: keepDate
          ? (current?.deliveryDate ?? null)
          : (result.nextDeliveryDates[0] ?? null),
      });
    },
    setDeliveryDate: (date) => {
      const current = get().context;
      if (current) persist({ ...current, deliveryDate: date });
    },
    clear: () => persist(null),
  };
});
