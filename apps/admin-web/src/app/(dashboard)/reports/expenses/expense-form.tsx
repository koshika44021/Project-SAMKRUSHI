'use client';

import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS, rupeesToPaise } from '@samkrushi/shared';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { SubmitButton } from '@/components/ui/client';
import { Alert, Field, inputClass } from '@/components/ui/primitives';
import { recordExpense } from './actions';

/** Record one expense total (or a negative correction with a note). */
export function ExpenseForm({ today }: { today: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [date, setDate] = useState(today);
  const [category, setCategory] = useState<string>('packaging');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <form
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        setNotice(null);
        let amountPaise: number;
        try {
          amountPaise = rupeesToPaise(amount.trim());
        } catch {
          setError('Enter the amount in rupees, e.g. 450 or -50 for a correction.');
          return;
        }
        startTransition(async () => {
          const result = await recordExpense({ date, category, amountPaise, note });
          if (result.ok) {
            setAmount('');
            setNote('');
            setNotice(result.message ?? 'Saved.');
            router.refresh();
          } else {
            setError(result.error.fieldErrors?.[0]?.message ?? result.error.message);
          }
        });
      }}
    >
      <Field label="Date" htmlFor="expense-date" required>
        <input
          id="expense-date"
          type="date"
          className={inputClass}
          max={today}
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
      </Field>
      <Field label="Category" htmlFor="expense-category" required>
        <select
          id="expense-category"
          className={inputClass}
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        >
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {EXPENSE_CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Amount in ₹" htmlFor="expense-amount" required>
        <input
          id="expense-amount"
          className={inputClass}
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
      </Field>
      <Field label="Note" htmlFor="expense-note">
        <input
          id="expense-note"
          className={inputClass}
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <div>
        <SubmitButton pending={pending}>Record expense</SubmitButton>
      </div>
      <div className="sm:col-span-2 lg:col-span-5">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {notice ? (
          <p className="text-sm text-emerald-700" data-testid="expense-notice">
            {notice}
          </p>
        ) : null}
      </div>
    </form>
  );
}
