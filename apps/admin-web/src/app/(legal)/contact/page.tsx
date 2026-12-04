import { PENDING_LEGAL_TEXT } from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { supportContacts } from '@/lib/server/legal';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Contact' };

/**
 * Public contact page (master §13.8). Support contacts come from settings
 * (DEV placeholders until the founders provide them, decision 45); the
 * business and grievance-officer details are founder/legal content.
 */
export default async function ContactPage() {
  const contacts = await supportContacts();
  const rows = [
    { label: 'Phone', value: contacts.phone },
    { label: 'Email', value: contacts.email },
    { label: 'Hours', value: contacts.hours },
  ].filter((r) => r.value);
  return (
    <article>
      <h1 className="text-2xl font-semibold text-slate-900">Contact</h1>
      <h2 className="mt-6 text-lg font-semibold">Customer support</h2>
      {rows.length ? (
        <dl
          className="mt-2 grid grid-cols-[6rem_1fr] gap-y-1 text-sm"
          data-testid="contact-support"
        >
          {rows.map((r) => (
            <div key={r.label} className="contents">
              <dt className="text-slate-500">{r.label}</dt>
              <dd>{r.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-slate-700">{PENDING_LEGAL_TEXT}</p>
      )}
      <p className="mt-2 text-sm text-slate-700">
        In the SAMKRUSHI app, open Account › Help &amp; support to chat with us about an order.
      </p>
      <h2 className="mt-6 text-lg font-semibold">Business and grievance officer details</h2>
      <p
        className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        data-testid="legal-pending"
      >
        {PENDING_LEGAL_TEXT}
      </p>
      <p className="mt-6 text-sm">
        <Link className="text-brand-700 hover:underline" href={'/delete-account' as Route}>
          Delete your SAMKRUSHI account
        </Link>
      </p>
    </article>
  );
}
