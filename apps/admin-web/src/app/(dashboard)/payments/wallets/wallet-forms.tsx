'use client';

import {
  formatInr,
  rupeesToPaise,
  type WalletAdjustmentKind,
  walletBalanceAfter,
} from '@samkrushi/shared';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState, useTransition } from 'react';
import { Drawer } from '@/components/ui/client';
import { Icon } from '@/components/ui/icons';
import { Alert, buttonClass, cx, Field, inputClass, Note } from '@/components/ui/primitives';
import { adjustWallet } from './actions';

type Errors = Partial<Record<'kind' | 'amountPaise' | 'reason', string>>;

/**
 * "Adjust balance" (design m2-admin 23): add a credit, or record a payout SAMKRUSHI made
 * outside the app (decisions 80–81). Shows the balance before and after; a reason is required.
 */
export function AdjustWalletButton({
  userId,
  name,
  balancePaise,
  version,
  label = 'Adjust balance',
  size = 'sm',
}: {
  userId: string;
  name: string;
  balancePaise: number;
  version: number;
  label?: string;
  size?: 'sm' | 'md';
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [kind, setKind] = useState<WalletAdjustmentKind>('credit');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);

  let amountPaise: number | null = null;
  try {
    amountPaise = amount.trim() ? rupeesToPaise(amount.trim()) : null;
  } catch {
    amountPaise = null;
  }
  const after =
    amountPaise !== null && amountPaise > 0
      ? walletBalanceAfter(balancePaise, kind, amountPaise)
      : null;

  const show = () => {
    setKind('credit');
    setAmount('');
    setReason('');
    setErrors({});
    setError(null);
    setOpen(true);
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (amountPaise === null || amountPaise <= 0) {
      setErrors({ amountPaise: 'Enter the amount in ₹, for example 64 or 64.50' });
      return;
    }
    startTransition(async () => {
      const result = await adjustWallet({
        userId,
        kind,
        amountPaise,
        expectedVersion: version,
        reason,
      });
      if (result.ok) {
        setOpen(false);
        router.refresh();
        return;
      }
      const fields = result.error.fieldErrors ?? [];
      const found: Errors = {};
      for (const f of fields) {
        if (f.field === 'kind' || f.field === 'amountPaise' || f.field === 'reason')
          found[f.field] = f.message;
      }
      setErrors(found);
      setError(Object.keys(found).length ? null : result.error.message);
    });
  };
  const formId = `wallet-adjust-${userId}`;
  const submitLabel =
    amountPaise !== null && amountPaise > 0
      ? kind === 'credit'
        ? `Add ${formatInr(amountPaise)} credit`
        : `Record ${formatInr(amountPaise)} payout`
      : kind === 'credit'
        ? 'Add credit'
        : 'Record payout';

  return (
    <>
      <button type="button" className={buttonClass('secondary', undefined, size)} onClick={show}>
        <Icon name="pencil" size={size === 'sm' ? 15 : 16} />
        {label}
      </button>
      <Drawer
        title={`Adjust wallet · ${name}`}
        description={`Balance ${formatInr(balancePaise)} · every change needs a reason and is audited`}
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <>
            <button
              type="button"
              className={buttonClass('secondary')}
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form={formId}
              disabled={pending}
              aria-busy={pending}
              className={buttonClass('primary')}
            >
              <Icon name="check" size={16} />
              {pending ? 'Saving…' : submitLabel}
            </button>
          </>
        }
      >
        <form id={formId} className="space-y-4 text-left" onSubmit={onSubmit}>
          <fieldset>
            <legend className="mb-1.5 text-xs font-medium text-ink-2">
              Type <span className="text-brand-deep">*</span>
            </legend>
            <div className="flex rounded-[11px] border border-line-2 bg-surface p-1">
              {(
                [
                  ['credit', 'Add credit'],
                  ['payout', 'Record payout'],
                ] as const
              ).map(([value, text]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={kind === value}
                  onClick={() => setKind(value)}
                  className={cx(
                    'h-9 flex-1 rounded-[9px] text-[13px] font-semibold',
                    kind === value ? 'bg-white text-ink shadow-sm' : 'text-ink-2 hover:text-ink',
                  )}
                >
                  {text}
                </button>
              ))}
            </div>
            {errors.kind ? (
              <p role="alert" className="mt-1 text-[11.5px] font-medium text-brand-deep">
                {errors.kind}
              </p>
            ) : null}
          </fieldset>
          <Field
            label="Amount in ₹"
            htmlFor={`${formId}-amount`}
            error={errors.amountPaise}
            required
          >
            <input
              id={`${formId}-amount`}
              className={inputClass}
              inputMode="decimal"
              value={amount}
              placeholder="64.00"
              aria-invalid={errors.amountPaise ? true : undefined}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <Field label="Reason" htmlFor={`${formId}-reason`} error={errors.reason} required>
            <input
              id={`${formId}-reason`}
              className={inputClass}
              value={reason}
              maxLength={500}
              placeholder={
                kind === 'credit'
                  ? 'For example: delivery failed, the customer asked for a credit'
                  : 'For example: paid by UPI on 18 Dec, reference …'
              }
              aria-invalid={errors.reason ? true : undefined}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <dl
            className="rounded-xl border border-line px-4 py-1"
            data-testid="wallet-balance-preview"
          >
            <div className="flex justify-between gap-3 border-b border-dashed border-line-2 py-2 text-[13px]">
              <dt className="text-ink-2">Balance now</dt>
              <dd className="font-semibold tabular-nums">{formatInr(balancePaise)}</dd>
            </div>
            <div className="flex justify-between gap-3 py-2 text-[13px]">
              <dt className="text-ink-2">Balance after</dt>
              <dd
                className={cx(
                  'font-semibold tabular-nums',
                  after !== null && after < 0 && 'text-brand-deep',
                )}
              >
                {after === null ? '—' : formatInr(after)}
              </dd>
            </div>
          </dl>
          <Note>
            Credits pay for packs and milk, never expire and can&apos;t be withdrawn. Use Record
            payout when SAMKRUSHI pays a balance to the customer outside the app, for example before
            an account deletion.
          </Note>
          {error ? <Alert tone="danger">{error}</Alert> : null}
        </form>
      </Drawer>
    </>
  );
}
