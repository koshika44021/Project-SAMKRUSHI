import { z } from 'zod';

/**
 * The three pack types (ADR-0021; decisions 65, 103). Code and the database
 * call them day packs, because m1 already uses "pack" for a size's quantity.
 * Its own module so that the checkout and fulfilment contracts both use it.
 */
export const DAY_PACK_CODES = ['three_day', 'five_day', 'one_week'] as const;
export const dayPackCodeSchema = z.enum(DAY_PACK_CODES);
export type DayPackCode = z.infer<typeof dayPackCodeSchema>;
/** The default the migration sets. Staff can move it in Settings › Packs. */
export const DEFAULT_DAY_PACK: DayPackCode = 'three_day';

/** A pack of an order as staff screens show it: "3-day pack · 4" (designs m2-admin 05, 09, 10). */
export const orderPackChipSchema = z.object({
  packType: dayPackCodeSchema,
  name: z.string(),
  itemCount: z.int().min(1),
});
export type OrderPackChip = z.infer<typeof orderPackChipSchema>;
