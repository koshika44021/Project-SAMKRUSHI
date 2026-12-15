import type { PackingSlot } from '@/lib/server/rpc-schemas';
import { formatSlotWindow } from '@/lib/format';

/** "06:00-08:00" → "6–8 AM". */
export function slotLabel(slot: string): string {
  const [start, end] = slot.split('-');
  return start && end ? formatSlotWindow(start, end) : slot;
}

const WEIGHTS = new Set(['kg', 'g', 'l', 'ml']);

/**
 * How much of a product the slot needs, as the pick list writes it (design
 * m2-admin 08): "214 kg" by weight, "140 bunch" for single pieces, or "108 × 6
 * pcs" when every size holds several pieces.
 */
export function neededText(product: PackingSlot['products'][number]): string {
  const unit = product.baseUnit;
  const [only] = product.sizes;
  if (!WEIGHTS.has(unit) && product.sizes.length === 1 && only && only.packQuantity !== '1') {
    return `${only.quantity} × ${only.packQuantity} ${unit}`;
  }
  return `${product.neededBase} ${unit}`;
}

/** Share of the needed quantity already packed, 0–100. */
export function pickedPercent(product: PackingSlot['products'][number]): number {
  const needed = Number(product.neededBase);
  return needed > 0 ? Math.round((Number(product.packedBase) / needed) * 100) : 0;
}

export const itemsText = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;
