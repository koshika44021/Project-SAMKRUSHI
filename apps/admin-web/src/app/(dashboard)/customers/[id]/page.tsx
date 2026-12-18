import {
  ADDRESS_LABEL_NAMES,
  type AddressLabel,
  formatBusinessDate,
  formatInr,
  SUPPORT_STAFF_STATUS_LABELS,
  SUPPORT_TOPIC_LABELS,
  type SupportTicketStatus,
  type SupportTopic,
  WALLET_ENTRY_STAFF_LABELS,
  type WalletEntryKind,
} from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { z } from 'zod';
import { Icon, type IconName } from '@/components/ui/icons';
import {
  Badge,
  buttonClass,
  Card,
  EmptyState,
  formatDateTimeIst,
  Kpi,
  Note,
  PageHeader,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { can, requireCapability } from '@/lib/auth/session';
import { formatDateIst, formatDayIst, formatPhone } from '@/lib/format';
import { customerDetailSchema } from '@/lib/server/rpc-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { OrderStatusBadge } from '../../_payments/status';
import { AdjustWalletButton } from '../../payments/wallets/wallet-forms';
import { CUSTOMER_STATUS_LABELS, CUSTOMER_STATUS_TONES, customerName } from '../status';

/** The icon of a wallet entry on the customer card (design m2-admin 04). */
function walletIcon(kind: WalletEntryKind, amountPaise: number): IconName {
  if (kind === 'payout') return 'wallet';
  if (kind === 'milk_payment') return 'milk';
  if (kind === 'order_payment') return 'cart';
  return amountPaise > 0 ? 'refresh' : 'wallet';
}

export const metadata: Metadata = { title: 'Customer' };

const PLATFORM_LABELS: Record<string, string> = { android: 'Android', ios: 'iPhone' };

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-dashed border-line-2 py-[7px] text-[13px] last:border-b-0">
      <span className="text-ink-2">{label}</span>
      <b className="text-right font-semibold">{children}</b>
    </div>
  );
}

function ListRow({
  icon,
  title,
  sub,
  right,
}: {
  icon: IconName;
  title: ReactNode;
  sub: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 px-[18px] py-[9px] [&+&]:border-t [&+&]:border-line">
      <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-tint text-brand-deep">
        <Icon name={icon} size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-[13.5px] font-semibold">{title}</b>
        <span className="block text-xs text-ink-3">{sub}</span>
      </span>
      {right}
    </div>
  );
}

/**
 * One customer (m2 design "Customer detail"; ADR-0018 §5, ADR-0022 §9): orders, support
 * chats for the support roles, profile, addresses and the wallet card. finance_admin and
 * super_admin adjust the wallet from here too. Family details stay private to the customer
 * (decision 64).
 */
export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireCapability('viewCustomers');
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_get_customer', { p_customer_id: id });
  const parsed = customerDetailSchema.safeParse(data);
  if (error || !parsed.success) notFound();
  const c = parsed.data;
  const name = customerName(c);
  const now = new Date();
  const stats = c.orderStats;
  const wallets = can(session, 'managePayments');

  const subtitle = [
    c.phone ? formatPhone(c.phone) : null,
    c.status === 'deleted' && c.anonymisedAt
      ? `anonymised on ${formatDateIst(c.anonymisedAt)}`
      : `customer since ${formatDateIst(c.since)}`,
    stats.lastPlacedAt ? `last order ${formatDayIst(stats.lastPlacedAt, now)}` : 'no orders yet',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <PageHeader
        title={name}
        breadcrumb={[{ label: 'Customers', href: '/customers' }, { label: name }]}
        description={subtitle}
        actions={
          <>
            {c.supportTickets ? (
              <a href="#support-chats" className={buttonClass('secondary')}>
                <Icon name="message" size={16} />
                Support chats · {c.supportTickets.length}
              </a>
            ) : null}
            {wallets && c.status !== 'deleted' ? (
              <AdjustWalletButton
                userId={c.id}
                name={name}
                balancePaise={c.wallet.balancePaise}
                version={c.wallet.version}
                label="Adjust wallet"
                size="md"
              />
            ) : null}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Kpi
              label="Orders"
              icon="cart"
              value={stats.total}
              testId="customer-orders"
              note={`${stats.delivered} delivered · ${stats.cancelled} cancelled`}
            />
            <Kpi
              label="Spent"
              icon="wallet"
              value={formatInr(stats.deliveredPaise)}
              testId="customer-spent"
              note="Delivered orders, after refunds"
            />
          </div>

          <Card flush title="Orders" description="The 10 most recent">
            {c.recentOrders.length === 0 ? (
              <div className="px-[18px] pb-4">
                <EmptyState title="No orders yet" />
              </div>
            ) : (
              <Table caption="Recent orders" bare>
                <thead>
                  <tr>
                    <Th>Order</Th>
                    <Th>Delivery</Th>
                    <Th className="text-right">Amount</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody data-testid="customer-recent-orders">
                  {c.recentOrders.map((o) => (
                    <tr key={o.id}>
                      <Td>
                        <Link
                          className="font-semibold text-brand-deep hover:underline"
                          href={`/orders/${o.id}` as Route}
                        >
                          {o.orderNumber}
                        </Link>
                        <span className="block text-[11.5px] text-ink-3">
                          {formatDateTimeIst(o.placedAt)}
                        </span>
                      </Td>
                      <Td>
                        {formatBusinessDate(o.deliveryDate)}
                        <span className="block text-[11.5px] text-ink-3">
                          {o.slotStartsAt.slice(0, 5)}–{o.slotEndsAt.slice(0, 5)}
                        </span>
                      </Td>
                      <Td className="text-right font-semibold tabular-nums">
                        {formatInr(o.totalPaise)}
                      </Td>
                      <Td>
                        <OrderStatusBadge status={o.status} />
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          {c.supportTickets ? (
            <div id="support-chats" className="scroll-mt-24">
              <Card
                flush
                title="Support chats"
                description={`${c.supportTickets.length} ${c.supportTickets.length === 1 ? 'chat' : 'chats'}`}
                testId="customer-support-chats"
              >
                {c.supportTickets.length === 0 ? (
                  <div className="px-[18px] pb-4">
                    <EmptyState title="No support chats" />
                  </div>
                ) : (
                  <div className="pb-1.5">
                    {c.supportTickets.map((t) => (
                      <ListRow
                        key={t.id}
                        icon="message"
                        title={
                          <Link
                            className="hover:underline"
                            href={`/support?ticket=${t.id}` as Route}
                          >
                            {SUPPORT_TOPIC_LABELS[t.topic as SupportTopic] ?? t.topic}
                          </Link>
                        }
                        sub={[t.ticketNumber, t.orderNumber, formatDayIst(t.lastMessageAt, now)]
                          .filter(Boolean)
                          .join(' · ')}
                        right={
                          <Badge tone={t.status === 'open' ? 'active' : 'neutral'}>
                            {SUPPORT_STAFF_STATUS_LABELS[t.status as SupportTicketStatus] ??
                              t.status}
                          </Badge>
                        }
                      />
                    ))}
                  </div>
                )}
              </Card>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-4">
          <Card title="Profile" testId="customer-profile">
            <Row label="Phone">{c.phone ? formatPhone(c.phone) : '—'}</Row>
            <Row label="Signed up">{formatDateIst(c.since)}</Row>
            <Row label="Last sign-in">
              {c.lastSignInAt ? formatDayIst(c.lastSignInAt, now) : '—'}
            </Row>
            <Row label="Notifications">
              {c.pushPlatforms.length
                ? `Allowed · ${c.pushPlatforms.map((p) => PLATFORM_LABELS[p] ?? p).join(', ')}`
                : 'Not allowed'}
            </Row>
            <Row label="Account">
              <Badge tone={CUSTOMER_STATUS_TONES[c.status]}>
                {CUSTOMER_STATUS_LABELS[c.status]}
              </Badge>
            </Row>
            {c.deletion && c.status !== 'active' ? (
              <Row label="Deletion asked">{formatDateIst(c.deletion.createdAt)}</Row>
            ) : null}
          </Card>

          <Card
            flush
            title="Addresses"
            description={`${c.addresses.length} saved`}
            testId="customer-addresses"
          >
            {c.addresses.length === 0 ? (
              <p className="px-[18px] pb-4 text-[12.5px] text-ink-3">No saved addresses.</p>
            ) : (
              <div className="pb-1.5">
                {c.addresses.map((a) => (
                  <ListRow
                    key={a.id}
                    icon="pin"
                    title={
                      <>
                        {ADDRESS_LABEL_NAMES[a.label as AddressLabel] ?? a.label}
                        {a.isDefault ? (
                          <span className="ml-1.5 align-middle">
                            <Badge tone="success" dot={false}>
                              Default
                            </Badge>
                          </span>
                        ) : null}
                      </>
                    }
                    sub={`${a.line}, ${a.locality}, ${a.city} ${a.pinCode}`}
                  />
                ))}
              </div>
            )}
          </Card>

          <Card
            flush
            title="Wallet"
            description={`Balance ${formatInr(c.wallet.balancePaise)}`}
            actions={
              wallets ? (
                <Link
                  href={`/payments/wallets?customer=${c.id}` as Route}
                  className="text-[12.5px] font-semibold text-brand-deep hover:underline"
                >
                  Full ledger
                </Link>
              ) : null
            }
            testId="customer-wallet"
          >
            {c.wallet.entries.length === 0 ? (
              <p className="px-[18px] pb-4 text-[12.5px] text-ink-3">No wallet entries yet.</p>
            ) : (
              <div className="pb-1.5">
                {c.wallet.entries.map((e) => (
                  <ListRow
                    key={e.id}
                    icon={walletIcon(e.kind, e.amountPaise)}
                    title={WALLET_ENTRY_STAFF_LABELS[e.kind]}
                    sub={[formatDayIst(e.createdAt, now), e.orderNumber]
                      .filter(Boolean)
                      .join(' · ')}
                    right={
                      <b
                        className={`text-[13.5px] font-semibold whitespace-nowrap tabular-nums ${e.amountPaise > 0 ? 'text-brand-deep' : ''}`}
                      >
                        {e.amountPaise > 0 ? '+' : '−'}
                        {formatInr(Math.abs(e.amountPaise))}
                      </b>
                    }
                  />
                ))}
              </div>
            )}
          </Card>

          <Note icon="lock">
            Family details are visible only to the customer (decision 64), so they are not shown to
            staff.
          </Note>
        </div>
      </div>
    </>
  );
}
