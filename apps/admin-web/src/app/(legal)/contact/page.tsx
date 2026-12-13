import { PENDING_LEGAL_TEXT } from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatPhone } from '@/lib/format';
import { supportContacts } from '@/lib/server/legal';
import { PendingNote, PublicCard } from '../legal-page';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Contact' };

const E164 = /^\+\d{8,15}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Public contact page (master §13.8). Support contacts come from settings
 * (DEV placeholders until the founders provide them, decision 45); the
 * business and grievance-officer details are founder/legal content.
 */
export default async function ContactPage() {
  const contacts = await supportContacts();
  const rows: { label: string; value: ReactNode }[] = [];
  if (contacts.phone) {
    rows.push({
      label: 'Phone',
      value: E164.test(contacts.phone) ? (
        <a className="hover:underline" href={`tel:${contacts.phone}`}>
          {formatPhone(contacts.phone)}
        </a>
      ) : (
        contacts.phone
      ),
    });
  }
  if (contacts.email) {
    rows.push({
      label: 'Email',
      value: EMAIL.test(contacts.email) ? (
        <a className="hover:underline" href={`mailto:${contacts.email}`}>
          {contacts.email}
        </a>
      ) : (
        contacts.email
      ),
    });
  }
  if (contacts.hours) rows.push({ label: 'Hours', value: contacts.hours });

  return (
    <PublicCard eyebrow="SUPPORT" title="Contact">
      <h2 className="mt-6 text-base font-bold">Customer support</h2>
      {rows.length ? (
        <dl
          className="mt-3 grid grid-cols-[6rem_1fr] gap-y-2 text-sm"
          data-testid="contact-support"
        >
          {rows.map((r) => (
            <div key={r.label} className="contents">
              <dt className="text-ink-3">{r.label}</dt>
              <dd className="font-medium text-ink">{r.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-ink-2">{PENDING_LEGAL_TEXT}</p>
      )}
      <p className="mt-3 text-sm leading-6 text-ink-2">
        In the SAMKRUSHI app, open Account › Help &amp; support to chat with us about an order.
      </p>
      <h2 className="mt-[22px] text-base font-bold">Business and grievance officer details</h2>
      <PendingNote className="mt-3" />
      <p className="mt-6 text-sm">
        <Link
          className="font-semibold text-brand-deep hover:underline"
          href={'/delete-account' as Route}
        >
          Delete your SAMKRUSHI account
        </Link>
      </p>
    </PublicCard>
  );
}
