'use client';

import { DELIVERY_FAILURE_REASONS, formatInr } from '@samkrushi/shared';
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
      {error ? <span className="ml-2 text-xs text-brand-deep">{error}</span> : null}
    </span>
  );
}

/**
 * Packs the order with the quantities ticked in the packing panel (design
 * m2-admin 08). The dialog confirms the packs and any shortfall first.
 */
export function PackOrderButton({
  orderId,
  orderNumber,
  version,
  lines,
  packCount,
  shortfallPaise,
  onDone,
}: {
  orderId: string;
  orderNumber: string;
  version: number;
  lines: {
    orderItemId: string;
    productName: string;
    skuLabel: string;
    quantity: number;
    packedQuantity: number;
  }[];
  packCount: number;
  shortfallPaise: number;
  onDone?: ((message: string) => void) | undefined;
}) {
  const { pending, error, run } = useRunner();
  const short = lines.filter((l) => l.packedQuantity < l.quantity);
  return (
    <ConfirmDialog triggerLabel="Pack order" triggerVariant="primary" title={`Pack ${orderNumber}`}>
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
                    packedQuantity: l.packedQuantity,
                  })),
                }),
              (message) => {
                close();
                onDone?.(message ?? 'Packed.');
              },
            );
          }}
        >
          <p className="text-sm text-ink-2">
            {packCount} {packCount === 1 ? 'pack' : 'packs'}, each with its label. Packing takes the
            stock out of inventory.
          </p>
          {short.length ? (
            <Alert tone="warning" title={`${short.length} short · ${formatInr(shortfallPaise)}`}>
              <ul className="space-y-0.5">
                {short.map((l) => (
                  <li key={l.orderItemId}>
                    {l.productName} · {l.skuLabel}: {l.packedQuantity} of {l.quantity}
                  </li>
                ))}
              </ul>
              <p className="mt-1">
                Removed from the order (no substitution) and refunded automatically for paid orders.
              </p>
            </Alert>
          ) : null}
          {error ? <Alert tone="danger">{error}</Alert> : null}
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
          <p className="text-sm text-ink-2">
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
