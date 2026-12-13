'use client';

import {
  DELIVERY_FAILURE_REASONS,
  formatInr,
  type RiderDelivery,
  rupeesToPaise,
} from '@samkrushi/shared';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { CodeInput } from '@/components/ui/client';
import { Icon } from '@/components/ui/icons';
import { buttonClass, cx } from '@/components/ui/primitives';
import { confirmDelivery, markFailed, markOutForDelivery } from '../actions';

type Result = { ok: boolean; message?: string; error?: { message: string } };

const PRIMARY = buttonClass('primary', 'w-full', 'lg');
// The design's secondary button with deep orange text; `!` because the variant sets the ink colour.
const SECONDARY = buttonClass('secondary', 'w-full text-brand-deep!', 'lg');

/** Stop actions (m1 design 15). Every outcome is decided by the server. */
export function RiderStop({
  delivery,
  deliveredLabel,
}: {
  delivery: RiderDelivery;
  /** "Today, 7:12 am", formatted on the server. */
  deliveredLabel: string | null;
}) {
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
      <p
        className="flex items-center justify-center gap-2 rounded-2xl bg-tint-2 p-4 text-center font-semibold text-brand-deep"
        data-testid="rider-delivered"
      >
        <Icon name="check" size={18} strokeWidth={2.6} />
        Delivered{deliveredLabel ? ` · ${deliveredLabel}` : ''}
      </p>
    );
  }
  if (delivery.status === 'failed') {
    return (
      <p className="rounded-2xl bg-tint p-4 text-center text-[13px] text-brand-deep">
        Not delivered: {delivery.failedReason}. Dispatch will reassign or return it.
      </p>
    );
  }

  if (delivery.status === 'assigned') {
    return (
      <div className="mt-auto flex flex-col gap-3 pt-6">
        {error ? (
          <p className="text-sm text-brand-deep" role="alert">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          className={PRIMARY}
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

  if (failing) {
    return (
      <div className="mt-3 flex flex-1 flex-col">
        <p className="text-[15px] font-semibold">Why couldn&apos;t you deliver?</p>
        <div className="mt-3 flex flex-col gap-2">
          {DELIVERY_FAILURE_REASONS.map((r) => (
            <label
              key={r}
              className={cx(
                'flex items-center gap-2.5 rounded-xl border bg-white p-3 text-[13px]',
                reason === r ? 'border-brand' : 'border-line',
              )}
            >
              <input
                type="radio"
                name="reason"
                checked={reason === r}
                onChange={() => setReason(r)}
                className="size-4 accent-brand"
              />
              {r}
            </label>
          ))}
          <input
            aria-label="Other reason"
            placeholder="Other reason"
            className="h-11 w-full rounded-xl border border-line-2 bg-white px-3 text-base focus:border-brand focus:ring-4 focus:ring-brand/15 focus:outline-none"
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        {error ? (
          <p className="mt-3 text-sm text-brand-deep" role="alert">
            {error}
          </p>
        ) : null}
        <div className="mt-auto flex flex-col gap-2.5 pt-6">
          <button
            type="button"
            className={PRIMARY}
            disabled={pending}
            onClick={() => run(() => markFailed({ assignmentId: delivery.assignmentId, reason }))}
            data-testid="rider-fail-confirm"
          >
            Confirm not delivered
          </button>
          <button type="button" className={SECONDARY} onClick={() => setFailing(false)}>
            Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-3 flex flex-1 flex-col gap-3">
      <div>
        <label htmlFor="delivery-code" className="block text-[15px] font-semibold">
          Enter delivery code
        </label>
        <p id="delivery-code-help" className="mt-0.5 text-[12.5px] text-ink-2">
          Ask the customer for the code in their app.
        </p>
      </div>
      <CodeInput
        id="delivery-code"
        length={4}
        maxLength={6}
        size="lg"
        highlight="empty"
        value={code}
        onChange={setCode}
        describedBy="delivery-code-help"
        testId="rider-code"
      />
      {delivery.codDuePaise > 0 ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white px-3.5 py-3">
          <label htmlFor="cash" className="text-[13px]">
            Cash collected
          </label>
          <span className="flex h-[38px] w-[120px] items-center gap-1 rounded-[11px] border border-line-2 bg-white px-3 focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/15">
            <span className="text-ink-3">₹</span>
            <input
              id="cash"
              inputMode="decimal"
              value={cash}
              onChange={(e) => setCash(e.target.value)}
              aria-describedby="cash-due"
              className="w-full min-w-0 bg-transparent text-right text-base font-semibold outline-none"
              data-testid="rider-cash"
            />
          </span>
          <span id="cash-due" className="sr-only">
            Due {formatInr(delivery.codDuePaise)}
          </span>
        </div>
      ) : null}
      {error ? (
        <p className="text-sm text-brand-deep" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-auto flex flex-col gap-2.5 pt-6">
        <button
          type="button"
          className={PRIMARY}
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
          className={SECONDARY}
          onClick={() => setFailing(true)}
          data-testid="rider-fail"
        >
          Couldn&apos;t deliver
        </button>
      </div>
    </div>
  );
}
