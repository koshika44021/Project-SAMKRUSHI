'use client';

import { DELIVERY_FAILURE_REASONS } from '@samkrushi/shared';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ConfirmDialog, SubmitButton } from '@/components/ui/client';
import { Alert, buttonClass, Field, inputClass } from '@/components/ui/primitives';
import { assignDelivery, packOrder, returnOrder, startPicking } from './actions';

type Result = {
  ok: boolean;
  message?: string;
  error?: { message: string; fieldErrors?: { message: string }[] };
};

function useRunner() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<Result>, onDone?: (message?: string) => void) => {
    setError(null);
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        onDone?.(result.message);
        router.refresh();
      } else {
        setError(
          result.error?.fieldErrors?.[0]?.message ?? result.error?.message ?? 'Could not save.',
        );
      }
    });
  };
  return { pending, error, run };
}

export function StartPickingButton({ orderId, version }: { orderId: string; version: number }) {
  const { pending, error, run } = useRunner();
  return (
    <span>
      <button
        type="button"
        className={buttonClass('secondary')}
        disabled={pending}
        onClick={() => run(() => startPicking({ orderId, expectedVersion: version }))}
        data-testid={`start-picking-${orderId}`}
      >
        Start picking
      </button>
      {error ? <span className="ml-2 text-xs text-red-700">{error}</span> : null}
    </span>
  );
}

export function PackOrderButton({
  orderId,
  orderNumber,
  version,
  lines,
  onDone,
}: {
  orderId: string;
  orderNumber: string;
  version: number;
  lines: { orderItemId: string; productName: string; skuLabel: string; quantity: number }[];
  onDone?: (message: string) => void;
}) {
  const { pending, error, run } = useRunner();
  const [packed, setPacked] = useState<Record<string, string>>(
    Object.fromEntries(lines.map((l) => [l.orderItemId, String(l.quantity)])),
  );
  return (
    <ConfirmDialog triggerLabel="Pack" triggerVariant="primary" title={`Pack ${orderNumber}`}>
      {(close) => (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            run(
              () =>
                packOrder({
                  orderId,
                  expectedVersion: version,
                  lines: lines.map((l) => ({
                    orderItemId: l.orderItemId,
                    packedQuantity: Number(packed[l.orderItemId] ?? 0),
                  })),
                }),
              (message) => {
                close();
                onDone?.(message ?? 'Packed.');
              },
            );
          }}
        >
          <p className="text-sm text-slate-700">
            Packing takes the stock out of inventory. Items you can&apos;t pack are removed from the
            order (no substitution) and refunded automatically for paid orders.
          </p>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {lines.map((l) => (
            <Field
              key={l.orderItemId}
              label={`${l.productName} · ${l.skuLabel} (ordered ${l.quantity})`}
              htmlFor={`pack-${l.orderItemId}`}
            >
              <input
                id={`pack-${l.orderItemId}`}
                className={inputClass}
                inputMode="numeric"
                value={packed[l.orderItemId] ?? ''}
                onChange={(event) => setPacked({ ...packed, [l.orderItemId]: event.target.value })}
              />
            </Field>
          ))}
          <div className="flex justify-end gap-2">
            <button type="button" className={buttonClass('secondary')} onClick={close}>
              Back
            </button>
            <SubmitButton pending={pending}>Confirm packed</SubmitButton>
          </div>
        </form>
      )}
    </ConfirmDialog>
  );
}

export function AssignRiderButton({
  orderId,
  orderNumber,
  riders,
  label = 'Assign',
}: {
  orderId: string;
  orderNumber: string;
  riders: { userId: string; name: string }[];
  label?: string;
}) {
  const { pending, error, run } = useRunner();
  const [rider, setRider] = useState(riders[0]?.userId ?? '');
  return (
    <ConfirmDialog triggerLabel={label} title={`${label} rider · ${orderNumber}`}>
      {(close) => (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            run(
              () => assignDelivery({ orderId, riderUserId: rider }),
              () => close(),
            );
          }}
        >
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {riders.length === 0 ? (
            <Alert tone="warning">
              No active riders. Add a staff member with the Rider role first.
            </Alert>
          ) : (
            <Field label="Rider" htmlFor={`rider-${orderId}`} required>
              <select
                id={`rider-${orderId}`}
                className={inputClass}
                value={rider}
                onChange={(e) => setRider(e.target.value)}
              >
                {riders.map((r) => (
                  <option key={r.userId} value={r.userId}>
                    {r.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className={buttonClass('secondary')} onClick={close}>
              Back
            </button>
            <SubmitButton pending={pending}>{label}</SubmitButton>
          </div>
        </form>
      )}
    </ConfirmDialog>
  );
}

export function ReturnOrderButton({
  orderId,
  orderNumber,
}: {
  orderId: string;
  orderNumber: string;
}) {
  const { pending, error, run } = useRunner();
  const [reason, setReason] = useState<string>(DELIVERY_FAILURE_REASONS[0]);
  return (
    <ConfirmDialog triggerLabel="Return" triggerVariant="danger" title={`Return ${orderNumber}`}>
      {(close) => (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            run(
              () => returnOrder({ orderId, reason }),
              () => close(),
            );
          }}
        >
          <p className="text-sm text-slate-700">
            The packed stock goes back to inventory. A paid order is refunded in full through
            Razorpay; cash on delivery is voided.
          </p>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Field label="Reason" htmlFor={`return-${orderId}`} required>
            <input
              id={`return-${orderId}`}
              className={inputClass}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <button type="button" className={buttonClass('secondary')} onClick={close}>
              Back
            </button>
            <SubmitButton pending={pending} variant="danger">
              Return order
            </SubmitButton>
          </div>
        </form>
      )}
    </ConfirmDialog>
  );
}
