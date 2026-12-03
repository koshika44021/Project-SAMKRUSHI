'use client';

import {
  DELIVERY_FAILURE_REASONS,
  formatInr,
  type RiderDelivery,
  rupeesToPaise,
} from '@samkrushi/shared';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { confirmDelivery, markFailed, markOutForDelivery } from '../actions';

type Result = { ok: boolean; message?: string; error?: { message: string } };

/** Stop actions (design 15). Every outcome is decided by the server. */
export function RiderStop({ delivery }: { delivery: RiderDelivery }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [cash, setCash] = useState(
    delivery.codDuePaise > 0 ? String(delivery.codDuePaise / 100) : '',
  );
  const [failing, setFailing] = useState(false);
  const [reason, setReason] = useState<string>(DELIVERY_FAILURE_REASONS[0]);

  const run = (fn: () => Promise<Result>, after?: () => void) => {
    setError(null);
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        after?.();
        router.refresh();
      } else {
        setError(result.error?.message ?? 'Something went wrong.');
      }
    });
  };

  if (delivery.status === 'delivered') {
    return (
      <p className="mt-6 rounded-xl bg-green-50 p-4 text-center font-semibold text-green-800">
        Delivered ✓
      </p>
    );
  }
  if (delivery.status === 'failed') {
    return (
      <p className="mt-6 rounded-xl bg-red-50 p-4 text-center text-red-800">
        Not delivered: {delivery.failedReason}. Dispatch will reassign or return it.
      </p>
    );
  }

  const primary =
    'w-full rounded-2xl bg-orange-500 py-4 text-lg font-semibold text-white disabled:opacity-60';
  const secondary =
    'w-full rounded-2xl border border-slate-300 bg-white py-4 text-lg font-semibold text-orange-700';

  if (delivery.status === 'assigned') {
    return (
      <div className="mt-auto space-y-3 pt-6">
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        <button
          type="button"
          className={primary}
          disabled={pending}
          onClick={() => run(() => markOutForDelivery(delivery.assignmentId))}
          data-testid="rider-start"
        >
          Start delivery
        </button>
      </div>
    );
  }

  const cashPaise = (() => {
    try {
      return cash.trim() ? rupeesToPaise(cash.trim()) : null;
    } catch {
      return null;
    }
  })();

  return (
    <div className="mt-6 flex flex-1 flex-col">
      {!failing ? (
        <>
          <label htmlFor="delivery-code" className="text-lg font-semibold">
            Enter delivery code
          </label>
          <p className="text-sm text-slate-500">Ask the customer for the code in their app.</p>
          <input
            id="delivery-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            className="mt-3 w-full rounded-2xl border-2 border-orange-300 bg-white p-4 text-center text-3xl font-bold tracking-[0.6em]"
            data-testid="rider-code"
          />
          {delivery.codDuePaise > 0 ? (
            <div className="mt-4 flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4">
              <label htmlFor="cash" className="text-sm">
                Cash collected (due {formatInr(delivery.codDuePaise)})
              </label>
              <input
                id="cash"
                inputMode="decimal"
                value={cash}
                onChange={(e) => setCash(e.target.value)}
                className="w-28 rounded-xl border border-slate-300 p-2 text-right font-semibold"
                data-testid="rider-cash"
              />
            </div>
          ) : null}
          {error ? (
            <p className="mt-3 text-sm text-red-700" role="alert">
              {error}
            </p>
          ) : null}
          <div className="mt-auto space-y-3 pt-6">
            <button
              type="button"
              className={primary}
              disabled={pending || code.length < 4}
              onClick={() =>
                run(() =>
                  confirmDelivery({
                    assignmentId: delivery.assignmentId,
                    code,
                    codCollectedPaise: delivery.codDuePaise > 0 ? cashPaise : null,
                  }),
                )
              }
              data-testid="rider-deliver"
            >
              Mark delivered
            </button>
            <button
              type="button"
              className={secondary}
              onClick={() => setFailing(true)}
              data-testid="rider-fail"
            >
              Couldn&apos;t deliver
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-lg font-semibold">Why couldn&apos;t you deliver?</p>
          <div className="mt-3 space-y-2">
            {DELIVERY_FAILURE_REASONS.map((r) => (
              <label
                key={r}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm"
              >
                <input
                  type="radio"
                  name="reason"
                  checked={reason === r}
                  onChange={() => setReason(r)}
                />
                {r}
              </label>
            ))}
            <input
              aria-label="Other reason"
              placeholder="Other reason"
              className="w-full rounded-xl border border-slate-300 p-3 text-sm"
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          {error ? <p className="mt-3 text-sm text-red-700">{error}</p> : null}
          <div className="mt-auto space-y-3 pt-6">
            <button
              type="button"
              className={primary}
              disabled={pending}
              onClick={() => run(() => markFailed({ assignmentId: delivery.assignmentId, reason }))}
              data-testid="rider-fail-confirm"
            >
              Confirm not delivered
            </button>
            <button type="button" className={secondary} onClick={() => setFailing(false)}>
              Back
            </button>
          </div>
        </>
      )}
    </div>
  );
}
