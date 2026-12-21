import { formatInr } from '@samkrushi/shared';
import type { Metadata } from 'next';
import Image from 'next/image';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { LOGO_COLOR, logoWidth } from '@/components/brand';
import { Icon } from '@/components/ui/icons';
import { buttonClass } from '@/components/ui/primitives';
import { formatBusinessDay, formatSlotWindow } from '@/lib/format';
import {
  type CheckoutSessionView,
  openCheckoutSession,
  paymentPageConfig,
  returnLink,
} from '@/lib/server/payments';
import { HostedCheckout } from './hosted-checkout';

/**
 * Hosted payment page (ADR-0008; same domain as the application, business
 * decision 28; m2 design M2-H). PUBLIC route: authenticated by the single-use,
 * short-lived checkout-session token only. The token is exchanged once on the
 * server for the server-created Razorpay order and amount; nothing here is
 * trusted by the backend — payment is confirmed only by the verified webhook or
 * a server-side provider lookup. No PII is shown or put in URLs.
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
    body: 'This is already paid or closed. Check it in the SAMKRUSHI app.',
  },
  unavailable: {
    title: 'Payment is not available right now',
    body: 'Go back to the SAMKRUSHI app and try again in a moment.',
  },
};

/** Seconds from now (this server's clock) until an instant; the fallback for `holdSeconds`. */
function secondsUntil(iso: string): number {
  return Math.max(0, Math.floor((Date.parse(iso) - Date.now()) / 1000));
}

/** Policy links; they open in a new tab so this single-use page stays open. */
const FOOTER_LINKS = [
  { href: '/privacy-policy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
  { href: '/refunds-and-cancellations', label: 'Refunds' },
];

export default async function PayPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const config = paymentPageConfig();
  const session = await openCheckoutSession(token);

  if (session.state !== 'ready' || (!config.simulator && !config.keyId)) {
    const message = CLOSED_MESSAGES[session.state === 'ready' ? 'unavailable' : session.state];
    const back =
      session.state !== 'ready' && session.returnUrl
        ? returnLink(session.returnUrl, session, 'closed')
        : null;
    return (
      <PayShell>
        <section className="rounded-2xl border border-line bg-white p-5 text-center">
          <h1 className="text-lg font-bold text-ink">{message?.title}</h1>
          <p className="mt-1.5 text-[13px] leading-5 text-ink-2">{message?.body}</p>
          {back ? (
            <a
              href={back}
              className={buttonClass('primary', 'mt-5 w-full', 'lg')}
              data-testid="pay-return"
            >
              Return to the app
            </a>
          ) : null}
        </section>
      </PayShell>
    );
  }

  // Counted down on the device from the server's figure, so a wrong phone clock doesn't matter.
  const holdSeconds = session.holdSeconds ?? secondsUntil(session.expiresAt);
  const milk = session.kind === 'milk';

  return (
    <PayShell>
      <section className="rounded-2xl border border-line bg-white p-4">
        <p className="text-xs text-ink-3">
          {milk ? 'Milk booking' : 'Order'} #{session.orderNumber}
        </p>
        <h1 className="mt-0.5 text-[26px] leading-8 font-bold text-ink" data-testid="pay-amount">
          {formatInr(session.amountPaise)}
        </h1>
        {milk ? <MilkSummary session={session} /> : <Summary session={session} />}
      </section>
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
        holdSeconds={holdSeconds}
        kind={milk ? 'milk' : 'order'}
        successUrl={returnLink(session.returnUrl, session, 'success')}
        failureUrl={returnLink(session.returnUrl, session, 'failed')}
        dismissUrl={returnLink(session.returnUrl, session, 'dismissed')}
      />
    </PayShell>
  );
}

/**
 * "7 items · Tue, 15 Dec, 8–10 AM" and the money lines, as the app's order summary has them, with
 * the wallet part when the order was paid partly from the wallet (app design 11's wallet row).
 */
function Summary({ session }: { session: Extract<CheckoutSessionView, { state: 'ready' }> }) {
  const {
    itemCount,
    deliveryDate,
    slotStartsAt,
    slotEndsAt,
    subtotalPaise,
    discountPaise = 0,
    deliveryFeePaise,
    taxPaise = 0,
    walletPaise = 0,
  } = session;
  const line = [
    itemCount !== undefined ? `${itemCount} ${itemCount === 1 ? 'item' : 'items'}` : null,
    deliveryDate && slotStartsAt && slotEndsAt
      ? `${formatBusinessDay(deliveryDate)}, ${formatSlotWindow(slotStartsAt, slotEndsAt)}`
      : null,
  ].filter(Boolean);
  const rows: [string, string][] = [];
  if (subtotalPaise !== undefined) rows.push(['Items total', formatInr(subtotalPaise)]);
  if (discountPaise > 0) rows.push(['Discount', `− ${formatInr(discountPaise)}`]);
  if (deliveryFeePaise !== undefined)
    rows.push(['Delivery fee', deliveryFeePaise === 0 ? 'Free' : formatInr(deliveryFeePaise)]);
  if (taxPaise > 0) rows.push(['Tax', formatInr(taxPaise)]);
  // Paid from the wallet first (decision 106); the amount above is the online rest.
  if (walletPaise > 0) rows.push(['Wallet', `− ${formatInr(walletPaise)}`]);

  return (
    <>
      {line.length ? (
        <p className="text-[12.5px] text-ink-2" data-testid="pay-summary">
          {line.join(' · ')}
        </p>
      ) : null}
      {rows.length ? (
        <dl className="mt-3 border-t border-line pt-1">
          {rows.map(([label, value]) => (
            <div
              key={label}
              className="flex justify-between gap-3 border-b border-dashed border-line-2 py-[7px] text-[13px]"
            >
              <dt className="text-ink-2">{label}</dt>
              <dd className="text-right font-semibold text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </>
  );
}

/**
 * A milk booking's summary in the same card (ADR-0022 §4): "Fresh cow milk · 29 days · 31 bottles
 * · Sat, 19 Dec – Mon, 18 Jan", then the milk total, the wallet part and the free delivery, as the
 * app's milk payment shows them (design m2-app 22). A change to another size also shows the part
 * the day's booked milk already paid (ADR-0022 §5).
 */
function MilkSummary({ session }: { session: Extract<CheckoutSessionView, { state: 'ready' }> }) {
  const { productName, firstDate, lastDate, daysCount, bottlesCount, subtotalPaise } = session;
  const walletPaise = session.walletPaise ?? 0;
  const creditPaise = session.creditPaise ?? 0;
  const line = [
    productName ?? null,
    daysCount !== undefined ? `${daysCount} ${daysCount === 1 ? 'day' : 'days'}` : null,
    bottlesCount !== undefined
      ? `${bottlesCount} ${bottlesCount === 1 ? 'bottle' : 'bottles'}`
      : null,
    firstDate && lastDate
      ? firstDate === lastDate
        ? formatBusinessDay(firstDate)
        : `${formatBusinessDay(firstDate)} – ${formatBusinessDay(lastDate)}`
      : null,
  ].filter(Boolean);
  const rows: [string, string][] = [];
  if (subtotalPaise !== undefined) rows.push(['Milk', formatInr(subtotalPaise)]);
  if (creditPaise > 0) rows.push(['Already paid', `− ${formatInr(creditPaise)}`]);
  if (walletPaise > 0) rows.push(['Wallet', `− ${formatInr(walletPaise)}`]);
  rows.push(['Delivery', 'Free']);
  return (
    <>
      {line.length ? (
        <p className="text-[12.5px] text-ink-2" data-testid="pay-summary">
          {line.join(' · ')}
        </p>
      ) : null}
      <dl className="mt-3 border-t border-line pt-1">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="flex justify-between gap-3 border-b border-dashed border-line-2 py-[7px] text-[13px]"
          >
            <dt className="text-ink-2">{label}</dt>
            <dd className="text-right font-semibold text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** Mobile web shell (m2 design): logo and "Secure payment", then the cards and the policy links. */
function PayShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-md items-center justify-between px-4 py-2.5">
          <Image
            src={LOGO_COLOR}
            alt="SAMKRUSHI"
            width={logoWidth(22)}
            height={22}
            loading="eager"
            className="h-[22px] w-auto"
          />
          <span className="flex items-center gap-1 text-[11.5px] text-ink-3">
            <Icon name="lock" size={13} />
            Secure payment
          </span>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3 p-3.5">
        {children}
        <nav
          aria-label="Policies"
          className="mt-auto flex justify-center gap-3.5 pt-6 pb-2 text-[11.5px] text-ink-3"
        >
          {FOOTER_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-ink-2 hover:underline"
            >
              {link.label}
            </a>
          ))}
        </nav>
      </main>
    </div>
  );
}
