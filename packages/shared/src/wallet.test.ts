import { describe, expect, it } from 'vitest';
import { DELETION_BLOCKER_MESSAGES, DELETION_BLOCKERS } from './support.ts';
import {
  WALLET_DEBIT_KINDS,
  WALLET_ENTRY_KINDS,
  WALLET_ENTRY_LABELS,
  walletAdjustmentSchema,
  walletBalanceAfter,
} from './wallet.ts';

const valid = {
  userId: '3f1c2e5a-9d4b-4c8a-8e2f-1a2b3c4d5e6f',
  kind: 'credit',
  amountPaise: 6400,
  expectedVersion: 0,
  reason: 'Customer was not reachable at 6:52 AM',
};

describe('wallet entries', () => {
  it('labels every kind and keeps the debits apart', () => {
    for (const kind of WALLET_ENTRY_KINDS) expect(WALLET_ENTRY_LABELS[kind]).toBeTruthy();
    expect(WALLET_DEBIT_KINDS).toEqual(['payout', 'order_payment', 'milk_payment']);
  });
});

describe('walletAdjustmentSchema', () => {
  it('takes a credit or a payout with an amount and a reason', () => {
    expect(walletAdjustmentSchema.parse(valid).amountPaise).toBe(6400);
    expect(walletAdjustmentSchema.parse({ ...valid, kind: 'payout' }).kind).toBe('payout');
  });

  it('refuses other kinds, no amount and a missing reason', () => {
    expect(walletAdjustmentSchema.safeParse({ ...valid, kind: 'gift' }).success).toBe(false);
    expect(walletAdjustmentSchema.safeParse({ ...valid, amountPaise: 0 }).success).toBe(false);
    expect(walletAdjustmentSchema.safeParse({ ...valid, amountPaise: 12.5 }).success).toBe(false);
    expect(walletAdjustmentSchema.safeParse({ ...valid, amountPaise: 100_000_001 }).success).toBe(
      false,
    );
    expect(walletAdjustmentSchema.safeParse({ ...valid, reason: 'x' }).success).toBe(false);
  });

  it('shows the balance after the change', () => {
    expect(walletBalanceAfter(6400, 'credit', 6400)).toBe(12800);
    expect(walletBalanceAfter(6400, 'payout', 6400)).toBe(0);
  });
});

describe('account deletion and the wallet (decision 82)', () => {
  it('names the wallet balance as a blocker', () => {
    expect(DELETION_BLOCKERS).toContain('wallet_balance');
    expect(DELETION_BLOCKER_MESSAGES.wallet_balance).toMatch(/wallet/);
  });
});
