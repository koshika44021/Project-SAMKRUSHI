'use client';

import { formatInr, rupeesToPaise } from '@samkrushi/shared';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ConfirmDialog, SubmitButton } from '@/components/ui/client';
import { Alert, buttonClass, Field, inputClass } from '@/components/ui/primitives';
import {
  cancelOrder,
  decideCancellationRequest,
  requestRefund,
  resolvePaymentException,
  retryRefund,
  updateCheckoutSetting,
} from './actions';

type Result = {
  ok: boolean;
  message?: string;
  error?: { message: string; fieldErrors?: { message: string }[] };
};

function useRunner() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const run = (fn: () => Promise<Result>, onDone?: () => void) => {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        setNotice(result.message ?? null);
        onDone?.();
        router.refresh();
      } else {
        setError(
          result.error?.fieldErrors?.[0]?.message ?? result.error?.message ?? 'Could not save.',
        );
      }
    });
  };
  return { pending, error, notice, run };
}

/** An order paid partly ('part') or only ('only') from the SAMKRUSHI wallet (decision 106). */
type WalletShare = 'part' | 'only' | null;

/** What a cancellation does with the money, as cancel_order_core does it. */
function cancelMoneyText(paid: boolean, wallet: WalletShare, refunded = false): string {
  if (refunded) return 'Everything paid was already refunded; nothing more is refunded.';
  if (!paid) {
    return wallet
      ? 'Nothing has been charged online; the payment is voided and the wallet part goes back to the customer’s wallet.'
      : 'Nothing has been charged; the payment is voided.';
  }
  if (wallet === 'only') {
    return 'The order was paid from the wallet; the paid amount goes back to the customer’s wallet at once (refund policy).';
  }
  return wallet
    ? 'The paid amount is refunded in full (refund policy): the online part through Razorpay, the wallet part back to the customer’s wallet at once.'
    : 'The paid amount is refunded in full through Razorpay (refund policy).';
}

export function CancelOrderButton({
  orderId,
  version,
  paid,
  wallet = null,
  refunded = false,
}: {
  orderId: string;
  version: number;
  paid: boolean;
  wallet?: WalletShare;
  /** Everything paid (online and from the wallet) is back already. */
  refunded?: boolean;
}) {
  const { pending, error, notice, run } = useRunner();
  const [reason, setReason] = useState('');
  return (
    <div>
      <ConfirmDialog triggerLabel="Cancel order" triggerVariant="danger" title="Cancel order">
        {(close) => (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              run(() => cancelOrder({ orderId, reason, expectedVersion: version }), close);
            }}
          >
            <p className="text-sm text-ink-2">
              Stock and the delivery slot are released. {cancelMoneyText(paid, wallet, refunded)}
            </p>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <Field label="Reason" htmlFor={`cancel-${orderId}`} required>
              <input
                id={`cancel-${orderId}`}
                className={inputClass}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <button type="button" className={buttonClass('secondary')} onClick={close}>
                Back
              </button>
              <SubmitButton pending={pending} variant="danger">
                Cancel order
              </SubmitButton>
            </div>
          </form>
        )}
      </ConfirmDialog>
      {notice ? (
        <p className="mt-2 text-sm text-brand-deep" data-testid="order-notice">
          {notice}
        </p>
      ) : null}
    </div>
  );
}

export function DecideCancellationButtons({
  cancellationId,
  version,
  orderId,
  paid,
  wallet = null,
}: {
  cancellationId: string;
  version: number;
  orderId: string;
  paid: boolean;
  wallet?: WalletShare;
}) {
  const { pending, error, notice, run } = useRunner();
  const [note, setNote] = useState('');
  return (
    <div className="flex flex-wrap items-start gap-2">
      <ConfirmDialog
        triggerLabel="Approve cancellation"
        title="Approve the customer's cancellation"
      >
        {(close) => (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              run(
                () =>
                  decideCancellationRequest(
                    { cancellationId, decision: 'approve', note, expectedVersion: version },
                    orderId,
                  ),
                close,
              );
            }}
          >
            <p className="text-sm text-ink-2">
              The order is cancelled. Held stock is released and packed stock goes back to its
              batches; a rider assignment that has not left is closed.{' '}
              {paid
                ? wallet
                  ? cancelMoneyText(paid, wallet)
                  : 'The paid amount is refunded through Razorpay.'
                : 'Nothing is charged.'}
            </p>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <Field label="Note (optional)" htmlFor={`approve-note-${cancellationId}`}>
              <input
                id={`approve-note-${cancellationId}`}
                className={inputClass}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <button type="button" className={buttonClass('secondary')} onClick={close}>
                Back
              </button>
              <SubmitButton pending={pending} variant="danger">
                Approve and cancel
              </SubmitButton>
            </div>
          </form>
        )}
      </ConfirmDialog>
      <ConfirmDialog triggerLabel="Reject" triggerVariant="secondary" title="Reject the request">
        {(close) => (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              run(
                () =>
                  decideCancellationRequest(
                    { cancellationId, decision: 'reject', note, expectedVersion: version },
                    orderId,
                  ),
                close,
              );
            }}
          >
            <p className="text-sm text-ink-2">The order continues. The customer sees your note.</p>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <Field label="Note for the customer" htmlFor={`reject-note-${cancellationId}`} required>
              <input
                id={`reject-note-${cancellationId}`}
                className={inputClass}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <button type="button" className={buttonClass('secondary')} onClick={close}>
                Back
              </button>
              <SubmitButton pending={pending}>Reject request</SubmitButton>
            </div>
          </form>
        )}
      </ConfirmDialog>
      {notice ? (
        <p className="w-full text-sm text-brand-deep" data-testid="cancellation-notice">
          {notice}
        </p>
      ) : null}
    </div>
  );
}

export function RefundButton({
  orderId,
  refundablePaise,
  walletPaise = 0,
}: {
  orderId: string;
  /** Both parts: what Razorpay can still refund plus the wallet part left. */
  refundablePaise: number;
  /** The wallet part left (decision 106): refunded after the online part, to the wallet. */
  walletPaise?: number;
}) {
  const { pending, error, notice, run } = useRunner();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const onlinePaise = refundablePaise - walletPaise;
  return (
    <div>
      <ConfirmDialog
        triggerLabel="Refund"
        title={walletPaise > 0 ? 'Refund' : 'Refund through Razorpay'}
      >
        {(close) => (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              let amountPaise: number | null = null;
              if (amount.trim()) {
                try {
                  amountPaise = rupeesToPaise(amount.trim());
                } catch {
                  return;
                }
              }
              run(
                () =>
                  requestRefund({
                    orderId,
                    amountPaise,
                    reason,
                    idempotencyKey: `admin-refund-${crypto.randomUUID()}`,
                  }),
                close,
              );
            }}
          >
            {walletPaise > 0 ? (
              <p className="text-sm text-ink-2" data-testid="refund-split">
                Refundable: <strong>{formatInr(refundablePaise)}</strong>.{' '}
                {onlinePaise > 0
                  ? `Up to ${formatInr(onlinePaise)} goes back through Razorpay first; the rest goes to the customer’s wallet at once.`
                  : 'It goes back to the customer’s wallet at once: the order was paid from the wallet.'}
              </p>
            ) : (
              <p className="text-sm text-ink-2">
                Refundable: <strong>{formatInr(refundablePaise)}</strong>. The order shows the
                refund as completed only after Razorpay confirms it.
              </p>
            )}
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <Field
              label="Amount in ₹ (empty = full refundable amount)"
              htmlFor={`refund-amount-${orderId}`}
            >
              <input
                id={`refund-amount-${orderId}`}
                className={inputClass}
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </Field>
            <Field label="Reason" htmlFor={`refund-reason-${orderId}`} required>
              <input
                id={`refund-reason-${orderId}`}
                className={inputClass}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <button type="button" className={buttonClass('secondary')} onClick={close}>
                Back
              </button>
              <SubmitButton pending={pending}>Refund</SubmitButton>
            </div>
          </form>
        )}
      </ConfirmDialog>
      {notice ? (
        <p className="mt-2 text-sm text-brand-deep" data-testid="refund-notice">
          {notice}
        </p>
      ) : null}
    </div>
  );
}

export function RetryRefundButton({ refundId, orderId }: { refundId: string; orderId: string }) {
  const { pending, error, notice, run } = useRunner();
  return (
    <span>
      <button
        type="button"
        className={buttonClass('secondary')}
        disabled={pending}
        onClick={() => run(() => retryRefund(refundId, orderId))}
      >
        Check / submit
      </button>
      {error ? <span className="ml-2 text-xs text-brand-deep">{error}</span> : null}
      {notice ? <span className="ml-2 text-xs text-brand-deep">{notice}</span> : null}
    </span>
  );
}

const ACTION_LABELS = {
  resolve: 'Resolve with a note',
  refund: 'Refund the captured amount',
  re_reserve: 'Re-reserve stock and confirm',
} as const;

export function ResolvePaymentExceptionButton({
  id,
  type,
  milkBooking = false,
}: {
  id: string;
  type: string;
  /** A milk booking's exception: refunded or resolved, never re-reserved (ADR-0022 §4). */
  milkBooking?: boolean;
}) {
  const { pending, error, run } = useRunner();
  const actions =
    type === 'capture_after_release'
      ? milkBooking
        ? (['refund', 'resolve'] as const)
        : (['re_reserve', 'refund', 'resolve'] as const)
      : type === 'unknown_provider_order' || type === 'refund_mismatch'
        ? (['resolve'] as const)
        : (['resolve', 'refund'] as const);
  const [action, setAction] = useState<(typeof actions)[number]>(actions[0]);
  const [note, setNote] = useState('');
  return (
    <ConfirmDialog triggerLabel="Resolve" title="Resolve payment exception">
      {(close) => (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            run(() => resolvePaymentException({ exceptionId: id, action, note }), close);
          }}
        >
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium text-ink-2">Action</legend>
            {actions.map((value) => (
              <label key={value} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name={`action-${id}`}
                  checked={action === value}
                  onChange={() => setAction(value)}
                />
                {ACTION_LABELS[value]}
              </label>
            ))}
          </fieldset>
          <Field label="Note" htmlFor={`exc-note-${id}`} required>
            <input
              id={`exc-note-${id}`}
              className={inputClass}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <button type="button" className={buttonClass('secondary')} onClick={close}>
              Back
            </button>
            <SubmitButton pending={pending}>Resolve</SubmitButton>
          </div>
        </form>
      )}
    </ConfirmDialog>
  );
}

export function CheckoutSettingEditor({
  settingKey,
  value,
  version,
}: {
  settingKey: string;
  value: string;
  version: number | null;
}) {
  const { pending, error, notice, run } = useRunner();
  const [draft, setDraft] = useState(value);
  const [reason, setReason] = useState('');
  const id = settingKey.replace(/[^a-z0-9]+/gi, '-');
  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () =>
            updateCheckoutSetting({
              key: settingKey,
              value: draft,
              expectedVersion: version,
              reason,
            }),
          () => setReason(''),
        );
      }}
    >
      <textarea
        id={`setting-${id}`}
        aria-label={`Value for ${settingKey}`}
        className={`${inputClass} font-mono text-xs`}
        rows={Math.min(8, Math.max(1, draft.split('\n').length))}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        data-testid={`setting-${id}`}
      />
      <div className="flex gap-2">
        <input
          aria-label={`Reason for changing ${settingKey}`}
          placeholder="Reason for the change"
          className={inputClass}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          data-testid={`setting-reason-${id}`}
        />
        <SubmitButton pending={pending}>Save</SubmitButton>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {notice ? <p className="text-sm text-brand-deep">{notice}</p> : null}
    </form>
  );
}
