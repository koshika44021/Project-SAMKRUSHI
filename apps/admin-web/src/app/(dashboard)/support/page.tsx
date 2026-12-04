import {
  formatBusinessDate,
  formatInr,
  ORDER_STATUS_LABELS,
  type OrderStatus,
  SUPPORT_STAFF_STATUS_LABELS,
  SUPPORT_TOPIC_LABELS,
  type SupportTicketStatus,
  type SupportTopic,
} from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import {
  Alert,
  Badge,
  buttonClass,
  cx,
  EmptyState,
  formatDateTimeIst,
  inputClass,
  PageHeader,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ReplyBox, TicketControls } from './ticket-panel';

export const metadata: Metadata = { title: 'Support' };

interface TicketListItem {
  id: string;
  ticketNumber: string;
  topic: SupportTopic;
  status: SupportTicketStatus;
  customerName: string | null;
  orderNumber: string | null;
  lastMessageAt: string;
  preview: string | null;
}
interface TicketDetail {
  id: string;
  ticketNumber: string;
  topic: SupportTopic;
  status: SupportTicketStatus;
  version: number;
  assignedTo: string | null;
  createdAt: string;
  customer: {
    name: string | null;
    phone: string | null;
    anonymised: boolean;
    orderCount: number;
    since: string;
  } | null;
  order: {
    id: string;
    orderNumber: string;
    status: OrderStatus;
    totalPaise: number;
    paymentMethod: string;
    deliveryDate: string;
    deliveredAt: string | null;
    items: { name: string; label: string; quantity: number }[] | null;
  } | null;
  messages: {
    id: string;
    authorKind: 'customer' | 'staff';
    isInternal: boolean;
    body: string;
    createdAt: string;
    authorName: string | null;
    attachments: { id: string }[];
  }[];
  agents: { userId: string; name: string }[];
}

const STATUS_TONES: Record<SupportTicketStatus, 'success' | 'warning' | 'neutral' | 'info'> = {
  open: 'success',
  waiting_on_customer: 'warning',
  resolved: 'neutral',
  closed: 'neutral',
};
const FILTERS = [
  { value: 'active', label: 'Active' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
  { value: 'all', label: 'All' },
] as const;

/**
 * Support inbox (WEB_ADMIN §16, design 17): support_agent and super_admin.
 * Tickets list, thread with internal notes (staff only), customer and order
 * panel. Support can't change payments; cancellations and refunds go
 * through the order page.
 */
export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; assigned?: string; q?: string; ticket?: string }>;
}) {
  await requireCapability('workSupport');
  const raw = await searchParams;
  const status = FILTERS.some((f) => f.value === raw.status) ? (raw.status as string) : 'active';
  const assigned = raw.assigned === 'me' || raw.assigned === 'unassigned' ? raw.assigned : 'all';
  const q = (raw.q ?? '').slice(0, 60);
  const supabase = await createSupabaseServerClient();
  const { data: list, error } = await supabase.rpc('admin_list_support_tickets', {
    p_status: status,
    p_assigned: assigned,
    p_search: q || undefined,
    p_page: 1,
    p_page_size: 50,
  });
  const tickets = ((list as { items?: TicketListItem[] } | null)?.items ?? []) as TicketListItem[];
  const counts = (list as { counts?: { open: number; waitingOnCustomer: number } } | null)?.counts;
  const selectedId = raw.ticket && /^[0-9a-f-]{36}$/.test(raw.ticket) ? raw.ticket : tickets[0]?.id;
  const { data: detailData } = selectedId
    ? await supabase.rpc('admin_get_support_ticket', { p_ticket_id: selectedId })
    : { data: null };
  const detail = detailData as unknown as TicketDetail | null;
  const query = (extra: Record<string, string>) =>
    `/support?${new URLSearchParams({ status, assigned, ...(q ? { q } : {}), ...extra }).toString()}` as Route;

  return (
    <>
      <PageHeader
        title="Support"
        description={
          counts
            ? `${counts.open} open · ${counts.waitingOnCustomer} waiting on customer`
            : undefined
        }
        actions={
          <>
            {(['all', 'me', 'unassigned'] as const).map((value) => (
              <Link
                key={value}
                href={
                  `/support?${new URLSearchParams({ status, assigned: value }).toString()}` as Route
                }
                className={buttonClass(assigned === value ? 'primary' : 'secondary')}
              >
                {value === 'all' ? 'Everyone' : value === 'me' ? 'Assigned to me' : 'Unassigned'}
              </Link>
            ))}
          </>
        }
      />
      {error ? <Alert tone="danger">Tickets could not be loaded. Reload the page.</Alert> : null}
      <div className="grid min-h-[32rem] overflow-hidden rounded-lg border border-slate-200 bg-white lg:grid-cols-[18rem_1fr_16rem]">
        <section className="border-r border-slate-200" aria-label="Tickets">
          <form method="get" className="flex gap-2 border-b border-slate-200 p-3">
            <input type="hidden" name="status" value={status} />
            <input type="hidden" name="assigned" value={assigned} />
            <input
              name="q"
              defaultValue={q}
              aria-label="Search tickets"
              placeholder="Search ticket, order, customer"
              className={inputClass}
            />
          </form>
          <div className="flex flex-wrap gap-1 border-b border-slate-200 p-2 text-xs">
            {FILTERS.map((f) => (
              <Link
                key={f.value}
                href={
                  `/support?${new URLSearchParams({ status: f.value, assigned }).toString()}` as Route
                }
                className={cx(
                  'rounded-full px-2 py-0.5',
                  status === f.value ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700',
                )}
              >
                {f.label}
              </Link>
            ))}
          </div>
          {tickets.length ? (
            <ul data-testid="support-tickets">
              {tickets.map((t) => (
                <li key={t.id}>
                  <Link
                    href={query({ ticket: t.id })}
                    className={cx(
                      'block border-b border-slate-100 px-3 py-3 hover:bg-slate-50',
                      t.id === selectedId ? 'border-l-4 border-l-brand-600 bg-orange-50' : '',
                    )}
                  >
                    <span className="flex justify-between gap-2 text-sm font-medium">
                      {SUPPORT_TOPIC_LABELS[t.topic]}
                      <span className="text-xs font-normal text-slate-500">
                        {formatDateTimeIst(t.lastMessageAt)}
                      </span>
                    </span>
                    <span className="block text-xs text-slate-600">
                      {t.customerName ?? 'Customer'} ·{' '}
                      {t.orderNumber ? `#${t.orderNumber}` : t.ticketNumber}
                    </span>
                    <span className="mt-1 inline-block">
                      <Badge tone={STATUS_TONES[t.status]}>
                        {SUPPORT_STAFF_STATUS_LABELS[t.status]}
                      </Badge>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-4">
              <EmptyState title="No tickets here" />
            </div>
          )}
        </section>

        <section className="flex min-w-0 flex-col" aria-label="Conversation">
          {detail ? (
            <>
              <header className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 p-4">
                <div>
                  <h2 className="font-semibold text-slate-900" data-testid="support-ticket-title">
                    {SUPPORT_TOPIC_LABELS[detail.topic]}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {detail.ticketNumber} · {detail.customer?.name ?? 'Customer'}
                    {detail.order ? ` · order #${detail.order.orderNumber}` : ''}
                  </p>
                </div>
                <TicketControls
                  ticketId={detail.id}
                  version={detail.version}
                  status={detail.status}
                  assignedTo={detail.assignedTo}
                  agents={detail.agents}
                />
              </header>
              <ol className="flex-1 space-y-3 bg-slate-50 p-4" data-testid="support-thread">
                {detail.messages.map((m) => (
                  <li
                    key={m.id}
                    className={cx(
                      'rounded-lg p-3 text-sm',
                      m.isInternal
                        ? 'border border-dashed border-amber-400 bg-amber-50'
                        : m.authorKind === 'staff'
                          ? 'ml-8 bg-orange-50'
                          : 'mr-8 border border-slate-200 bg-white',
                    )}
                  >
                    <p className="text-xs font-semibold text-slate-700">
                      {m.authorKind === 'customer'
                        ? (detail.customer?.name ?? 'Customer')
                        : (m.authorName ?? 'Staff')}
                      {m.isInternal ? ' · Internal note, not visible to customer' : ''}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-slate-800">{m.body}</p>
                    {m.attachments.length ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {m.attachments.map((a, index) => (
                          <a
                            key={a.id}
                            href={`/support/attachments/${a.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs text-brand-700 underline"
                          >
                            Photo {index + 1}
                          </a>
                        ))}
                      </div>
                    ) : null}
                    <p className="mt-1 text-xs text-slate-500">{formatDateTimeIst(m.createdAt)}</p>
                  </li>
                ))}
              </ol>
              <ReplyBox ticketId={detail.id} closed={detail.status === 'closed'} />
            </>
          ) : (
            <div className="p-6">
              <EmptyState title="Choose a ticket" />
            </div>
          )}
        </section>

        <aside className="border-l border-slate-200 p-4 text-sm" aria-label="Customer and order">
          {detail?.customer ? (
            <>
              <p className="font-semibold">
                {detail.customer.anonymised
                  ? 'Deleted account'
                  : (detail.customer.name ?? 'Customer')}
              </p>
              <p className="text-xs text-slate-500">
                {detail.customer.phone ?? '—'} · {detail.customer.orderCount} orders · since{' '}
                {formatBusinessDate(detail.customer.since.slice(0, 10))}
              </p>
            </>
          ) : null}
          {detail?.order ? (
            <div className="mt-4 border-t border-slate-200 pt-3">
              <Link
                href={`/orders/${detail.order.id}` as Route}
                className="text-xs font-semibold text-brand-700 uppercase hover:underline"
              >
                Order #{detail.order.orderNumber}
              </Link>
              <ul className="mt-2 space-y-1">
                {(detail.order.items ?? []).map((i) => (
                  <li key={`${i.name}-${i.label}`}>
                    {i.name}{' '}
                    <span className="text-xs text-slate-500">
                      {i.label} × {i.quantity}
                    </span>
                  </li>
                ))}
              </ul>
              <dl className="mt-3 space-y-1 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Status</dt>
                  <dd>{ORDER_STATUS_LABELS[detail.order.status]}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Total</dt>
                  <dd>
                    {formatInr(detail.order.totalPaise)} ·{' '}
                    {detail.order.paymentMethod === 'cod' ? 'COD' : 'Online'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Delivery</dt>
                  <dd>
                    {detail.order.deliveredAt
                      ? formatDateTimeIst(detail.order.deliveredAt)
                      : formatBusinessDate(detail.order.deliveryDate)}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-xs text-slate-500">
                Cancellations and refunds are handled on the order page.
              </p>
            </div>
          ) : detail ? (
            <p className="mt-4 text-xs text-slate-500">No order linked.</p>
          ) : null}
        </aside>
      </div>
    </>
  );
}
