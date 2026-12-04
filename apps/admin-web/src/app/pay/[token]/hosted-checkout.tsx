'use client';

import Script from 'next/script';
import { useCallback, useState, useTransition } from 'react';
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

export function HostedCheckout(props: Props) {
  const [ready, setReady] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const open = useCallback(() => {
    if (!window.Razorpay || !props.keyId) return;
    const checkout = new window.Razorpay({
      key: props.keyId,
      order_id: props.providerOrderId,
      amount: props.amountPaise,
      currency: props.currency,
      name: props.storeName,
      description: `Order ${props.orderNumber}`,
      theme: { color: '#F98029' },
      ...(props.prefillContact ? { prefill: { contact: props.prefillContact } } : {}),
      retry: { enabled: true },
      // The handler's signature data is NOT trusted; the server confirms.
      handler: () => go(props.successUrl),
      modal: { ondismiss: () => go(props.dismissUrl), escape: false, confirm_close: true },
    });
    checkout.open();
  }, [props]);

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
      <div className="mt-6 space-y-2 rounded-xl border border-dashed border-amber-400 bg-amber-50 p-4 text-left">
        <p className="text-xs font-semibold tracking-wide text-amber-800 uppercase">
          DEV payment simulator — no real money
        </p>
        <button
          type="button"
          disabled={pending}
          onClick={() => simulate('success')}
          className="w-full rounded-lg bg-brand-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
          data-testid="sim-pay-success"
        >
          Pay successfully
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => simulate('success_no_webhook')}
          className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-800 disabled:opacity-60"
          data-testid="sim-pay-delayed"
        >
          Pay — webhook delayed
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => simulate('failure')}
          className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-800 disabled:opacity-60"
          data-testid="sim-pay-failure"
        >
          Payment fails
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => go(props.dismissUrl)}
          className="w-full px-4 py-2 text-sm font-medium text-brand-700"
          data-testid="sim-pay-cancel"
        >
          Close without paying
        </button>
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
      </div>
    );
  }

  return (
    <>
      <Script
        src="https://checkout.razorpay.com/v1/checkout.js"
        nonce={props.nonce}
        strategy="afterInteractive"
        onReady={() => {
          setReady(true);
          open();
        }}
      />
      <button
        type="button"
        disabled={!ready}
        onClick={open}
        className="mt-6 w-full rounded-lg bg-brand-600 px-4 py-3 text-base font-semibold text-white disabled:opacity-60"
        data-testid="pay-open"
      >
        {ready ? 'Pay securely' : 'Loading secure payment…'}
      </button>
      <button
        type="button"
        onClick={() => go(props.dismissUrl)}
        className="mt-3 w-full px-4 py-2 text-sm font-medium text-brand-700"
      >
        Back to the app
      </button>
    </>
  );
}
