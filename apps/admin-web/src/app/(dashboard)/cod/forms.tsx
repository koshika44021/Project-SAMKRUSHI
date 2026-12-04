'use client';

import { formatInr, rupeesToPaise } from '@samkrushi/shared';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ConfirmDialog, SubmitButton } from '@/components/ui/client';
import { Alert, buttonClass, Field, inputClass } from '@/components/ui/primitives';
import { closeCodDay, recordCodDeposit } from './actions';

type Result = {
  ok: boolean;
  message?: string;
  error?: { message: string; fieldErrors?: { message: string }[] };
};

function useRunner() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<Result>, onDone?: () => void) => {
    setError(null);
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        onDone?.();
        router.refresh();
      } else {
        setError(
          result.error?.fieldErrors?.[0]?.message ?? result.error?.message ?? 'Could not save.',
        );
      }
    });
  };
  return { pending, error, setError, run };
}

export function RecordDepositButton({
  riderUserId,
  riderName,
  date,
}: {
  riderUserId: string;
  riderName: string;
  date: string;
}) {
  const { pending, error, setError, run } = useRunner();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  return (
    <ConfirmDialog
      triggerLabel="Record cash"
      triggerVariant="secondary"
      title={`Cash from ${riderName}`}
    >
      {(close) => (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            let amountPaise: number;
            try {
              amountPaise = rupeesToPaise(amount.trim());
            } catch {
              setError('Enter the amount in rupees, e.g. 450 or -50 for a correction.');
              return;
            }
            run(
              () => recordCodDeposit({ riderUserId, date, amountPaise, note }),
              () => {
                setAmount('');
                setNote('');
                close();
              },
            );
          }}
        >
          <p className="text-sm text-slate-700">
            Record cash received from the rider. A negative amount is a correction and needs a note.
          </p>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Field label="Amount in ₹" htmlFor={`cod-amount-${riderUserId}`} required>
            <input
              id={`cod-amount-${riderUserId}`}
              className={inputClass}
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <Field label="Note" htmlFor={`cod-note-${riderUserId}`}>
            <input
              id={`cod-note-${riderUserId}`}
              className={inputClass}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <button type="button" className={buttonClass('secondary')} onClick={close}>
              Back
            </button>
            <SubmitButton pending={pending}>Record</SubmitButton>
          </div>
        </form>
      )}
    </ConfirmDialog>
  );
}

export function CloseDayButton({
  riderUserId,
  riderName,
  date,
  variancePaise,
}: {
  riderUserId: string;
  riderName: string;
  date: string;
  variancePaise: number;
}) {
  const { pending, error, run } = useRunner();
  const [reason, setReason] = useState('');
  return (
    <ConfirmDialog triggerLabel="Close day" title={`Close the day for ${riderName}`}>
      {(close) => (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            run(() => closeCodDay({ riderUserId, date, reason }), close);
          }}
        >
          <p className="text-sm text-slate-700">
            {variancePaise === 0
              ? 'Cash deposited matches cash collected.'
              : `Difference: ${formatInr(variancePaise)} (${variancePaise < 0 ? 'short' : 'over'}). Give the reason.`}{' '}
            A closed day takes no more deposits.
          </p>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {variancePaise !== 0 ? (
            <Field label="Reason for the difference" htmlFor={`cod-reason-${riderUserId}`} required>
              <input
                id={`cod-reason-${riderUserId}`}
                className={inputClass}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
          ) : null}
          <div className="flex justify-end gap-2">
            <button type="button" className={buttonClass('secondary')} onClick={close}>
              Back
            </button>
            <SubmitButton pending={pending}>Close day</SubmitButton>
          </div>
        </form>
      )}
    </ConfirmDialog>
  );
}
