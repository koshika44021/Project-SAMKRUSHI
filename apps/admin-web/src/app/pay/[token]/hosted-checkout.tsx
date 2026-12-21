'use client';

import { formatInr } from '@samkrushi/shared';
import Script from 'next/script';
import { useCallback, useState, useTransition } from 'react';
import { useCountdown } from '@/components/ui/client';
import { Icon } from '@/components/ui/icons';
import { buttonClass } from '@/components/ui/primitives';
import { formatCountdown } from '@/lib/format';
import { simulateDevPayment } from '../actions';

/**
 * Opens Razorpay Standard Checkout for the server-created order (ADR-0008).
 * Every outcome only redirects to the app return link; the app then asks the
 * server. In local development the DEV simulator replaces checkout.js and
 * drives tools/razorpay-mock (which sends real, signed webhooks).
 */
interface Props {
  nonce: string | undefined;
  simulator: boolean;
  keyId: string | null;
  providerOrderId: string;
  amountPaise: number;
  currency: string;
  orderNumber: string;
  storeName: string;
  prefillContact: string | null;
  /** Seconds left on the stock and slot hold (decision 33), from the server's clock. */
  holdSeconds: number;
  /** An order, or a milk booking's online part (ADR-0022 §4). */
  kind: 'order' | 'milk';
  successUrl: string;
  failureUrl: string;
  dismissUrl: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, handler: () => void) => void;
}
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

const go = (url: string) => {
  window.location.href = url;
};

/**
 * "Your items are held for 14:32 more minutes", or that the hold has ended. A milk booking holds
 * its bottles the same way.
 */
function HoldNotice({ left, kind }: { left: number; kind: 'order' | 'milk' }) {
  const what = kind === 'milk' ? 'milk days' : 'items';
  return (
    <div
      className="flex items-center gap-2.5 rounded-2xl border border-line bg-white px-3.5 py-3 text-[12.5px] leading-[18px]"
      data-testid="pay-hold"
    >
      <Icon name="clock" size={18} className="text-brand-deep" />
      {left > 0 ? (
        <span>
          Your {what} are held for <b className="font-bold">{formatCountdown(left)}</b> more
          minutes.
        </span>
      ) : (
        <span>
          The hold on your {what} has ended. Go back to the SAMKRUSHI app to check your{' '}
          {kind === 'milk' ? 'booking' : 'order'}.
        </span>
      )}
    </div>
  );
}

export function HostedCheckout(props: Props) {
  const [ready, setReady] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const left = useCountdown(props.holdSeconds);
  // After the hold the order is released; paying then would only lead to a refund.
  const ended = left <= 0;

  const open = useCallback(() => {
    if (!window.Razorpay || !props.keyId) return;
    const checkout = new window.Razorpay({
      key: props.keyId,
      order_id: props.providerOrderId,
      amount: props.amountPaise,
      currency: props.currency,
      name: props.storeName,
      description: `${props.kind === 'milk' ? 'Milk booking' : 'Order'} ${props.orderNumber}`,
      theme: { color: '#F98029' },
      ...(props.prefillContact ? { prefill: { contact: props.prefillContact } } : {}),
      retry: { enabled: true },
      // The handler's signature data is NOT trusted; the server confirms.
      handler: () => go(props.successUrl),
      modal: { ondismiss: () => go(props.dismissUrl), escape: false, confirm_close: true },
    });
    checkout.open();
  }, [props]);

  const back = (
    <button
      type="button"
      onClick={() => go(props.dismissUrl)}
      className={ended ? buttonClass('primary', 'w-full', 'lg') : buttonClass('ghost', 'mx-auto')}
    >
      Back to the app
    </button>
  );

  if (props.simulator) {
    const simulate = (outcome: 'success' | 'success_no_webhook' | 'failure') =>
      startTransition(async () => {
        setError(null);
        const result = await simulateDevPayment(props.providerOrderId, outcome);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        go(outcome === 'failure' ? props.failureUrl : props.successUrl);
      });
    return (
      <>
        <HoldNotice left={left} kind={props.kind} />
        <div className="flex flex-col gap-2 rounded-2xl border border-dashed border-brand-deep/45 bg-tint p-4">
          <p className="text-xs font-semibold tracking-wide text-brand-deep uppercase">
            DEV payment simulator — no real money
          </p>
          <button
            type="button"
            disabled={pending || ended}
            onClick={() => simulate('success')}
            className={buttonClass('primary', 'w-full', 'lg')}
            data-testid="sim-pay-success"
          >
            Pay successfully
          </button>
          <button
            type="button"
            disabled={pending || ended}
            onClick={() => simulate('success_no_webhook')}
            className={buttonClass('secondary', 'w-full', 'lg')}
            data-testid="sim-pay-delayed"
          >
            Pay — webhook delayed
          </button>
          <button
            type="button"
            disabled={pending || ended}
            onClick={() => simulate('failure')}
            className={buttonClass('secondary', 'w-full', 'lg')}
            data-testid="sim-pay-failure"
          >
            Payment fails
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => go(props.dismissUrl)}
            className={buttonClass('ghost', 'mx-auto')}
            data-testid="sim-pay-cancel"
          >
            Close without paying
          </button>
          {error ? <p className="text-sm text-brand-deep">{error}</p> : null}
        </div>
      </>
    );
  }

  return (
    <>
      <HoldNotice left={left} kind={props.kind} />
      <Script
        src="https://checkout.razorpay.com/v1/checkout.js"
        nonce={props.nonce}
        strategy="afterInteractive"
        onReady={() => {
          setReady(true);
          if (!ended) open();
        }}
      />
      {ended ? null : (
        <button
          type="button"
          disabled={!ready}
          onClick={open}
          className={buttonClass('primary', 'w-full', 'lg')}
          data-testid="pay-open"
        >
          {ready ? `Pay ${formatInr(props.amountPaise)} with Razorpay` : 'Loading secure payment…'}
        </button>
      )}
      <p className="text-center text-[11.5px] leading-4 text-ink-3">
        UPI, cards and net banking. You&apos;ll come back to the SAMKRUSHI app when you&apos;re
        done.
      </p>
      {back}
    </>
  );
}
