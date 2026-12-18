import { z } from 'zod';
import { reasonSchema } from './farmer.ts';

/**
 * The SAMKRUSHI wallet (ADR-0022 §6; decisions 75, 80–82, 106). An append-only ledger per
 * customer; the balance is the sum of its entries and never goes below ₹0. It pays for packs
 * and milk, never expires and can't be withdrawn; SAMKRUSHI pays a balance out itself.
 * These mirror `public.wallet_entry_kind`.
 */
export const WALLET_ENTRY_KINDS = [
  'milk_day_cancelled',
  'milk_day_changed',
  'milk_day_failed',
  'staff_credit',
  'payout',
  'order_payment',
  'milk_payment',
  'payment_returned',
  'order_refund',
] as const;
export const walletEntryKindSchema = z.enum(WALLET_ENTRY_KINDS);
export type WalletEntryKind = z.infer<typeof walletEntryKindSchema>;

/** Kinds that take money out of the wallet (stored as negative amounts). */
export const WALLET_DEBIT_KINDS: readonly WalletEntryKind[] = [
  'payout',
  'order_payment',
  'milk_payment',
];

/** Entry titles the customer and staff read (designs m2-app 25, m2-admin 22). */
export const WALLET_ENTRY_LABELS: Record<WalletEntryKind, string> = {
  milk_day_cancelled: 'Milk cancelled',
  milk_day_changed: 'Milk changed',
  milk_day_failed: 'Milk not delivered',
  staff_credit: 'Credit from SAMKRUSHI',
  payout: 'Paid out to you',
  order_payment: 'Used for an order',
  milk_payment: 'Used for a milk booking',
  payment_returned: 'Returned: payment not completed',
  order_refund: 'Refund to your wallet',
};

/** Staff wording for the same entries (the Wallets ledger and the customer card). */
export const WALLET_ENTRY_STAFF_LABELS: Record<WalletEntryKind, string> = {
  ...WALLET_ENTRY_LABELS,
  payout: 'Payout recorded',
  staff_credit: 'Credit added',
};

/** How the wallet works (design m2-app 25). */
export const WALLET_RULES = [
  'Cancelled milk days and credits from SAMKRUSHI land here.',
  'Used on your next pack order or milk booking.',
  'Never expires.',
  "Can't be withdrawn to a bank account.",
] as const;

export const WALLET_ADJUSTMENT_KINDS = ['credit', 'payout'] as const;
export type WalletAdjustmentKind = (typeof WALLET_ADJUSTMENT_KINDS)[number];

/** Largest single staff credit or payout the database takes (₹10,00,000, a technical bound). */
export const WALLET_ADJUSTMENT_MAX_PAISE = 100_000_000;

/**
 * Staff "Add credit" or "Record payout" (design m2-admin 23; decisions 80–81). The server
 * also checks the role, that a payout doesn't exceed the balance and the wallet version.
 */
export const walletAdjustmentSchema = z.object({
  userId: z.uuid(),
  kind: z.enum(WALLET_ADJUSTMENT_KINDS, { error: 'Choose Add credit or Record payout' }),
  amountPaise: z
    .int({ error: 'Enter the amount in ₹' })
    .min(1, 'Enter an amount above ₹0')
    .max(WALLET_ADJUSTMENT_MAX_PAISE, 'Enter an amount up to ₹10,00,000'),
  expectedVersion: z.int().min(0),
  reason: reasonSchema,
});
export type WalletAdjustment = z.infer<typeof walletAdjustmentSchema>;

/** The balance a staff adjustment leaves (design m2-admin 23: "Balance after"). */
export function walletBalanceAfter(
  balancePaise: number,
  kind: WalletAdjustmentKind,
  amountPaise: number,
): number {
  return kind === 'credit' ? balancePaise + amountPaise : balancePaise - amountPaise;
}
