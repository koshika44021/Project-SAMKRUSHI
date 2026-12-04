import { formatInr } from '@samkrushi/shared';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { openCheckoutSession, paymentPageConfig, returnLink } from '@/lib/server/payments';
import { HostedCheckout } from './hosted-checkout';

/**
 * Hosted payment page (ADR-0008; same domain as the application, business
 * decision 28). PUBLIC route: authenticated by the single-use, short-lived
 * checkout-session token only. The token is exchanged once on the server for
 * the server-created Razorpay order and amount; nothing here is trusted by
 * the backend — payment is confirmed only by the verified webhook or a
 * server-side provider lookup. No PII is shown or put in URLs.
 */
export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Secure payment',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

const CLOSED_MESSAGES: Record<string, { title: string; body: string }> = {
  invalid: {
    title: 'Payment link not valid',
    body: 'Open the payment again from the SAMKRUSHI app.',
  },
  used: {
    title: 'This payment link was already opened',
    body: 'Go back to the SAMKRUSHI app to check your order or try paying again.',
  },
  expired: {
    title: 'This payment link has expired',
    body: 'Go back to the SAMKRUSHI app to check your order.',
  },
  paid_or_closed: {
    title: 'Nothing to pay',
    body: 'This order is already paid or closed. Check it in the SAMKRUSHI app.',
  },
  unavailable: {
    title: 'Payment is not available right now',
    body: 'Go back to the SAMKRUSHI app and try again in a moment.',
  },
};

export default async function PayPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const config = paymentPageConfig();
  const session = await openCheckoutSession(token);

  if (session.state !== 'ready' || (!config.simulator && !config.keyId)) {
    const message = CLOSED_MESSAGES[session.state === 'ready' ? 'unavailable' : session.state];
    const back =
      session.state !== 'ready' && session.returnUrl
        ? returnLink(session.returnUrl, session.orderId, 'closed')
        : null;
    return (
      <PayShell>
        <h1 className="text-xl font-semibold text-slate-900">{message?.title}</h1>
        <p className="mt-2 text-sm text-slate-600">{message?.body}</p>
        {back ? (
          <a
            href={back}
            className="mt-6 inline-block rounded-lg bg-brand-600 px-5 py-3 text-sm font-semibold text-white"
            data-testid="pay-return"
          >
            Return to the app
          </a>
        ) : null}
      </PayShell>
    );
  }

  return (
    <PayShell>
      <p className="text-sm text-slate-500">{session.storeName ?? 'SAMKRUSHI'}</p>
      <h1 className="mt-1 text-2xl font-bold text-slate-900" data-testid="pay-amount">
        {formatInr(session.amountPaise)}
      </h1>
      <p className="mt-1 text-sm text-slate-600">Order {session.orderNumber}</p>
      <HostedCheckout
        nonce={nonce}
        simulator={config.simulator}
        keyId={config.keyId}
        providerOrderId={session.providerOrderId}
        amountPaise={session.amountPaise}
        currency={session.currency}
        orderNumber={session.orderNumber}
        storeName={session.storeName ?? 'SAMKRUSHI'}
        prefillContact={session.prefillContact ?? null}
        successUrl={returnLink(session.returnUrl, session.orderId, 'success')}
        failureUrl={returnLink(session.returnUrl, session.orderId, 'failed')}
        dismissUrl={returnLink(session.returnUrl, session.orderId, 'dismissed')}
      />
      <p className="mt-6 text-xs text-slate-500">
        You&apos;ll pay on a secure Razorpay page and come straight back to the SAMKRUSHI app.
      </p>
    </PayShell>
  );
}

function PayShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        {children}
      </div>
    </main>
  );
}
