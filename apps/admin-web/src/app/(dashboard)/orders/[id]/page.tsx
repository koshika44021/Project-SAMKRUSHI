import {
  CANCELLATION_REASON_LABELS,
  type CancellationReasonCode,
  formatInr,
  ORDER_STATUS_LABELS,
  type OrderStatus,
  PAYMENT_STATUS_LABELS,
  type PaymentStatus,
} from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { Icon } from '@/components/ui/icons';
import { ProductThumb } from '@/components/ui/product-thumb';
import {
  Alert,
  Badge,
  buttonClass,
  Card,
  cx,
  formatDateTimeIst,
  PageHeader,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { can, requireCapability } from '@/lib/auth/session';
import {
  formatBusinessDay,
  formatDayTimeIst,
  formatPhone,
  formatSlotWindow,
  formatTimeIst,
} from '@/lib/format';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  CancelOrderButton,
  DecideCancellationButtons,
  RefundButton,
  RetryRefundButton,
} from '../../_payments/buttons';
import {
  OrderStatusBadge,
  PaymentExceptionBadge,
  PaymentStatusBadge,
  RefundStatusBadge,
} from '../../_payments/status';
import { itemsText } from '../../picking/format';

export const metadata: Metadata = { title: 'Order' };

/** Who changed the status, as the timeline writes it. */
const SOURCE_LABELS: Record<string, string> = {
  customer: 'customer',
  admin: 'staff',
  payment_webhook: 'Razorpay',
  reconciliation: 'payment check',
  system: 'system',
  rider: 'rider',
};

/** Statuses with packs worth a label; the RPC returns labels for any order. */
const LABEL_STATUSES: readonly OrderStatus[] = [
  'confirmed',
  'processing',
  'packed',
  'out_for_delivery',
  'delivered',
  'delivery_failed',
  'returned',
];

interface HistoryRow {
  id: string;
  old_status: string | null;
  new_status: string;
  old_payment_status: string | null;
  new_payment_status: string;
  source: string;
  reason: string | null;
  created_at: string;
}

/** Reasons the order RPCs write that the step title already says. */
const TITLE_REASONS = new Set([
  'order placed',
  'payment captured',
  'picking started',
  'out for delivery',
  'refund processed',
  'assigned to rider',
]);
const REASON_TEXT: Record<string, string> = { 'delivered (code verified)': 'code verified' };

/**
 * One timeline step (design m2-admin 06) for a status history row: the status
 * or payment change, or what happened when neither changed ("Assigned to …").
 */
function timelineStep(
  h: HistoryRow,
  {
    packCount,
    cod,
    walletOnly,
    rider,
  }: { packCount: number; cod: boolean; walletOnly: boolean; rider: string | null },
): { title: string; sub: string } {
  let title: string;
  let detail =
    h.reason && !TITLE_REASONS.has(h.reason) ? (REASON_TEXT[h.reason] ?? h.reason) : null;
  if (!h.old_status) {
    title = cod
      ? 'Placed, cash on delivery'
      : walletOnly
        ? 'Placed, paid from the wallet'
        : 'Placed';
  } else if (h.new_status !== h.old_status) {
    title =
      h.new_status === 'confirmed' && h.new_payment_status === 'captured'
        ? 'Paid and confirmed'
        : h.new_status === 'processing'
          ? 'Picking started'
          : h.new_status === 'packed' && packCount > 1
            ? `Packed (${packCount} packs)`
            : (ORDER_STATUS_LABELS[h.new_status as OrderStatus] ?? h.new_status);
  } else if (h.new_payment_status !== h.old_payment_status) {
    title = PAYMENT_STATUS_LABELS[h.new_payment_status as PaymentStatus] ?? h.new_payment_status;
  } else if (h.reason === 'assigned to rider') {
    title = rider ? `Assigned to ${rider}` : 'Assigned to a rider';
  } else {
    title = h.reason ? `${h.reason.charAt(0).toUpperCase()}${h.reason.slice(1)}` : 'Updated';
    detail = null;
  }
  const actor = h.source === 'rider' && rider ? rider : (SOURCE_LABELS[h.source] ?? h.source);
  return {
    title,
    sub: [formatDayTimeIst(h.created_at), actor, detail].filter(Boolean).join(' · '),
  };
}

/**
 * Order detail (WEB_ADMIN §12, §15; design m2-admin 06): the order's packs with
 * their lines and packing state, delivery, payment per pack and the timeline,
 * then the payment records and refunds for finance. Snapshots are immutable;
 * status changes only through the workflow actions.
 */
export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireCapability('viewOrders');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createSupabaseServerClient();
  const { data: order } = await supabase
    .from('orders')
    .select(
      'id, order_number, status, payment_status, payment_method, subtotal_paise, discount_paise, delivery_fee_paise, tax_paise, tax_mode, tax_configured, total_paise, wallet_paise, fulfilment_adjustment_paise, delivery_date, slot_starts_at, slot_ends_at, shipping_address_snapshot, reservation_expires_at, placed_at, confirmed_at, packed_at, delivered_at, cancelled_at, cancellation_reason, policy_versions, version',
    )
    .eq('id', id)
    .maybeSingle();
  if (!order) notFound();

  const payments = can(session, 'managePayments');
  const [
    { data: packRows },
    { data: itemRows },
    { data: assignments },
    { data: packing },
    { data: cancellationRequests },
    tickets,
  ] = await Promise.all([
    supabase
      .from('order_day_packs')
      .select('id, position, name_snapshot, item_count, subtotal_paise')
      .eq('order_id', id)
      .order('position'),
    supabase
      .from('order_items')
      .select(
        'id, line_number, order_day_pack_id, product_id, product_name_snapshot, sku_label_snapshot, quantity, unit_price_paise, line_total_paise',
      )
      .eq('order_id', id)
      .order('line_number'),
    supabase
      .from('delivery_assignments')
      .select(
        'id, status, rider_user_id, cod_due_paise, cod_collected_paise, failed_reason, proof_type, assigned_at, out_at, delivered_at',
      )
      .eq('order_id', id)
      .order('assigned_at'),
    supabase
      .from('order_packing_lines')
      .select('order_item_id, packed_quantity, shortfall_paise')
      .eq('order_id', id),
    supabase
      .from('order_cancellation_requests')
      .select(
        'id, version, status, reason_code, reason_text, decision_note, created_at, decided_at',
      )
      .eq('order_id', id)
      .order('created_at', { ascending: false }),
    can(session, 'workSupport')
      ? supabase
          .from('support_tickets')
          .select('id, ticket_number, created_at')
          .eq('order_id', id)
          .order('created_at', { ascending: false })
          .limit(1)
      : null,
  ]);
  const items = itemRows ?? [];
  const riderIds = [...new Set((assignments ?? []).map((a) => a.rider_user_id))];
  const [images, riders, history, payment, events, refunds, exceptions, sessions, walletBack] =
    await Promise.all([
      items.length
        ? supabase
            .from('product_images')
            .select('product_id, storage_key')
            .in('product_id', [...new Set(items.map((i) => i.product_id))])
            .eq('is_primary', true)
        : null,
      riderIds.length ? supabase.rpc('staff_display_names', { p_user_ids: riderIds }) : null,
      supabase
        .from('order_status_history')
        .select(
          'id, old_status, new_status, old_payment_status, new_payment_status, source, reason, created_at',
        )
        .eq('order_id', id)
        .order('created_at'),
      payments
        ? supabase
            .from('payments')
            .select(
              'provider_order_id, provider_payment_id, amount_paise, status, captured_amount_paise, refunded_amount_paise, captured_at, last_attempt_failed_at, last_failure_reason',
            )
            .eq('order_id', id)
            .maybeSingle()
        : null,
      payments
        ? supabase
            .from('payment_events')
            .select('id, event_type, source, status, amount_paise, processing_note, received_at')
            .eq('order_id', id)
            .order('received_at')
        : null,
      payments
        ? supabase
            .from('refunds')
            .select(
              'id, amount_paise, status, source, reason, provider_refund_id, failure_reason, created_at, processed_at',
            )
            .eq('order_id', id)
            .order('created_at')
        : null,
      payments
        ? supabase
            .from('payment_exceptions')
            .select('id, exception_type, status, created_at')
            .eq('order_id', id)
            .order('created_at')
        : null,
      payments
        ? supabase
            .from('checkout_sessions')
            .select('id, created_at, expires_at, opened_at, revoked_at')
            .eq('order_id', id)
            .order('created_at')
        : null,
      // What came back to the wallet: refunds' wallet parts and an unpaid order's wallet part.
      payments && order.wallet_paise > 0
        ? supabase
            .from('wallet_entries')
            .select('id, kind, amount_paise, reason, created_at')
            .eq('order_id', id)
            .in('kind', ['order_refund', 'payment_returned'])
            .order('created_at')
        : null,
    ]);

  const address = order.shipping_address_snapshot as Record<string, string | null>;
  const cod = order.payment_method === 'cod';
  const pay = payment?.data;
  const refundRows = refunds?.data ?? [];
  const walletRows = walletBack?.data ?? [];
  const paid = ['captured', 'partially_refunded', 'refunded'].includes(order.payment_status);
  // Paid partly or only from the wallet (decision 106): the online payment is the rest.
  const onlinePaise = cod ? 0 : order.total_paise - order.wallet_paise;
  const walletOnly = !cod && order.wallet_paise > 0 && onlinePaise === 0;
  const onlineRefundable = pay
    ? pay.captured_amount_paise -
      refundRows
        .filter((r) => !['failed', 'cancelled'].includes(r.status))
        .reduce((s, r) => s + r.amount_paise, 0)
    : 0;
  // A refund goes to the card or UPI first and the rest to the wallet (create_refund).
  const walletRefundable =
    paid && order.payment_status !== 'refunded'
      ? Math.max(0, order.wallet_paise - walletRows.reduce((s, e) => s + e.amount_paise, 0))
      : 0;
  const refundable = onlineRefundable + walletRefundable;
  // Mirrors order.cancellation_policy staffCancellableStatuses (decision 42); the RPC re-checks.
  const cancellable = ['pending_payment', 'confirmed', 'processing', 'packed'].includes(
    order.status,
  );
  const openRequest = (cancellationRequests ?? []).find((r) => r.status === 'requested');
  const lastRequest = (cancellationRequests ?? [])[0];
  const ticket = tickets?.data?.[0];

  const packs = packRows ?? [];
  const imageOf = new Map((images?.data ?? []).map((i) => [i.product_id, i.storage_key]));
  const riderName = new Map((riders?.data ?? []).map((r) => [r.user_id, r.full_name]));
  const packedOf = new Map((packing ?? []).map((p) => [p.order_item_id, p]));
  const shortfall = (packing ?? []).reduce((sum, p) => sum + p.shortfall_paise, 0);
  const assignment = (assignments ?? []).at(-1);
  const assignmentRider = assignment ? (riderName.get(assignment.rider_user_id) ?? 'Rider') : null;
  // Orders from before packs are one pack and one label (ADR-0021 §6).
  const labelCount = Math.max(packs.length, 1);
  const sections = packs.length
    ? packs.map((p) => ({
        key: p.id,
        name: p.name_snapshot as string | null,
        meta: `${itemsText(p.item_count)} · ${formatInr(p.subtotal_paise)}`,
        lines: items.filter((i) => i.order_day_pack_id === p.id),
      }))
    : [{ key: 'items', name: null, meta: '', lines: items }];
  // The rider of the assignment that was current when a history row was written.
  const riderAt = (at: string) => {
    const current = (assignments ?? []).filter((a) => a.assigned_at <= at).at(-1);
    return current ? (riderName.get(current.rider_user_id) ?? null) : null;
  };
  const steps = ((history.data ?? []) as HistoryRow[]).map((h) => ({
    id: h.id,
    ...timelineStep(h, { packCount: packs.length, cod, walletOnly, rider: riderAt(h.created_at) }),
  }));
  const paymentStatus = PAYMENT_STATUS_LABELS[order.payment_status as PaymentStatus];
  // With a wallet part the online line names its amount, so the two lines add up to the total.
  const razorpay = order.wallet_paise > 0 ? `Razorpay ${formatInr(onlinePaise)}` : 'Razorpay';
  const paymentText = cod
    ? `Cash on delivery · ${order.payment_status === 'cash_due' ? 'to collect' : paymentStatus.toLowerCase()}`
    : walletOnly
      ? `From the wallet · ${paymentStatus.toLowerCase()}`
      : pay?.captured_at
        ? `${razorpay} · captured ${formatTimeIst(pay.captured_at)}`
        : `${razorpay} · ${paymentStatus.toLowerCase()}`;
  const placed = `placed ${formatDayTimeIst(order.placed_at)}`;
  const delivered = order.delivered_at
    ? ` · delivered ${formatDayTimeIst(order.delivered_at)}`
    : '';

  return (
    <>
      <PageHeader
        title={order.order_number}
        breadcrumb={[{ label: 'Orders', href: '/orders' }, { label: order.order_number }]}
        description={`${address.recipientName ? `${address.recipientName} · ` : ''}${placed}${delivered}`}
        actions={
          <>
            {ticket ? (
              <Link
                href={`/support?ticket=${ticket.id}` as Route}
                className={buttonClass('secondary')}
                title={ticket.ticket_number}
              >
                <Icon name="message" size={16} />
                Support chat
              </Link>
            ) : null}
            {cancellable && can(session, 'manageOrders') ? (
              <CancelOrderButton
                orderId={order.id}
                version={order.version}
                paid={
                  order.payment_status === 'captured' ||
                  order.payment_status === 'partially_refunded'
                }
                wallet={order.wallet_paise > 0 ? (walletOnly ? 'only' : 'part') : null}
                refunded={order.payment_status === 'refunded'}
              />
            ) : null}
            {payments && refundable > 0 ? (
              <RefundButton
                orderId={order.id}
                refundablePaise={refundable}
                walletPaise={walletRefundable}
              />
            ) : null}
            {can(session, 'managePicking') &&
            LABEL_STATUSES.includes(order.status as OrderStatus) ? (
              <Link
                href={`/picking/print?kind=labels&order=${order.id}` as Route}
                className={buttonClass('secondary')}
              >
                <Icon name="printer" size={16} />
                Pack labels
              </Link>
            ) : null}
          </>
        }
      />
      {order.cancellation_reason ? (
        <div className="mb-4">
          <Alert tone="warning" title="Cancelled">
            {order.cancellation_reason} · {formatDateTimeIst(order.cancelled_at)}
          </Alert>
        </div>
      ) : null}
      {lastRequest ? (
        <div className="mb-4" data-testid="cancellation-request">
          <Alert
            tone={openRequest ? 'warning' : 'info'}
            title={
              openRequest
                ? 'The customer asked to cancel this order'
                : `Customer cancellation request ${lastRequest.status}`
            }
          >
            <p>
              {CANCELLATION_REASON_LABELS[lastRequest.reason_code as CancellationReasonCode]}
              {lastRequest.reason_text ? `: ${lastRequest.reason_text}` : ''} ·{' '}
              {formatDateTimeIst(lastRequest.created_at)}
            </p>
            {lastRequest.decision_note ? (
              <p className="mt-1">Decision note: {lastRequest.decision_note}</p>
            ) : null}
            {openRequest && can(session, 'manageOrders') ? (
              <div className="mt-3">
                <DecideCancellationButtons
                  cancellationId={openRequest.id}
                  version={openRequest.version}
                  orderId={order.id}
                  paid={
                    order.payment_status === 'captured' ||
                    order.payment_status === 'partially_refunded'
                  }
                  wallet={order.wallet_paise > 0 ? (walletOnly ? 'only' : 'part') : null}
                />
              </div>
            ) : null}
          </Alert>
        </div>
      ) : null}
      {(exceptions?.data ?? []).some((e) => e.status === 'open') ? (
        <div className="mb-4">
          <Alert tone="danger" title="Open payment exception">
            Automatic changes are blocked until finance resolves it on the Payment exceptions page.
          </Alert>
        </div>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card
          flush
          title={packs.length ? 'Packs' : 'Items'}
          description={
            packs.length
              ? 'Each pack is packed and labelled separately; all packs travel in one delivery'
              : 'Ordered before packs: one label for the whole order'
          }
          actions={
            <div className="flex flex-wrap items-center gap-2" data-testid="order-status">
              <OrderStatusBadge status={order.status} />
              <PaymentStatusBadge status={order.payment_status} />
              {order.status === 'pending_payment' && order.reservation_expires_at ? (
                <span className="text-xs text-ink-2">
                  Hold until {formatDateTimeIst(order.reservation_expires_at)}
                </span>
              ) : null}
            </div>
          }
          testId="order-packs"
        >
          {sections.map((section) => (
            <div key={section.key} data-testid={`order-pack-${section.key}`}>
              {section.name ? (
                <div className="flex flex-wrap items-center gap-2.5 border-y border-line bg-surface px-[18px] py-3">
                  <Icon name="package" size={18} strokeWidth={2.2} className="text-brand-deep" />
                  <h3 className="text-sm font-bold text-ink">{section.name}</h3>
                  <span className="text-[12.5px] text-ink-3">{section.meta}</span>
                  {order.packed_at ? (
                    <span className="ml-auto">
                      <Badge tone="success">Packed {formatTimeIst(order.packed_at)}</Badge>
                    </span>
                  ) : null}
                </div>
              ) : (
                <div className="border-t border-line" />
              )}
              <ul>
                {section.lines.map((line) => {
                  const packedLine = packedOf.get(line.id);
                  return (
                    <li
                      key={line.id}
                      className="flex items-center gap-3 px-[18px] py-[9px] [&+&]:border-t [&+&]:border-line"
                    >
                      <ProductThumb
                        imageKey={imageOf.get(line.product_id) ?? null}
                        name={line.product_name_snapshot}
                        size={44}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-semibold text-ink">
                          {line.product_name_snapshot}
                        </p>
                        <p className="text-xs text-ink-3">{line.sku_label_snapshot}</p>
                      </div>
                      <span className="w-14 text-right text-[13px] font-semibold tabular-nums">
                        × {line.quantity}
                      </span>
                      <span className="flex w-[130px] justify-end">
                        {!packedLine ? null : packedLine.packed_quantity >= line.quantity ? (
                          <Badge tone="success" dot={false}>
                            Picked
                          </Badge>
                        ) : (
                          <Badge tone="warning" dot={false}>
                            {packedLine.packed_quantity === 0
                              ? 'Not packed'
                              : `Packed ${packedLine.packed_quantity} of ${line.quantity}`}
                          </Badge>
                        )}
                      </span>
                      <span
                        className={cx(
                          'w-20 text-right text-[13px] font-bold tabular-nums',
                          packedLine?.packed_quantity === 0 && 'text-ink-3 line-through',
                        )}
                      >
                        {formatInr(line.line_total_paise)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </Card>

        <div className="flex flex-col gap-4">
          <Card title="Delivery">
            <dl data-testid="order-fulfilment">
              <Kv label="Slot">
                {formatBusinessDay(order.delivery_date)} ·{' '}
                {formatSlotWindow(order.slot_starts_at.slice(0, 5), order.slot_ends_at.slice(0, 5))}
              </Kv>
              <Kv label="Address">
                {address.line1}
                {address.line2 ? `, ${address.line2}` : ''}
                {address.landmark ? (
                  <span className="block font-normal text-ink-2">{address.landmark}</span>
                ) : null}
                <span className="block font-normal text-ink-2">
                  {address.locality}, {address.city} {address.pinCode}
                </span>
              </Kv>
              <Kv label="Contact">
                {address.recipientName}
                {address.contactPhone ? (
                  <span className="block font-normal whitespace-nowrap text-ink-2">
                    {formatPhone(address.contactPhone)}
                  </span>
                ) : null}
              </Kv>
              <Kv label="Rider">
                {assignment ? (
                  <>
                    {assignmentRider}
                    {assignment.status === 'delivered' ? null : (
                      <span className="block font-normal text-ink-2">
                        {assignment.status.replace(/_/g, ' ')}
                        {assignment.failed_reason ? ` · ${assignment.failed_reason}` : ''}
                      </span>
                    )}
                  </>
                ) : (
                  'Not assigned yet'
                )}
              </Kv>
              <Kv label="Delivery code">
                {assignment?.delivered_at && assignment.proof_type === 'otp'
                  ? `Verified at ${formatTimeIst(assignment.delivered_at)}`
                  : 'Not used yet'}
              </Kv>
              <Kv label="Packing">
                {packing?.length
                  ? shortfall > 0
                    ? `Packed short: ${formatInr(shortfall)} removed, no substitution`
                    : 'Packed in full'
                  : 'Not packed yet'}
              </Kv>
              {assignment && assignment.cod_due_paise > 0 ? (
                <Kv label="Cash to collect">
                  {formatInr(assignment.cod_due_paise)}
                  {assignment.cod_collected_paise !== null
                    ? ` · collected ${formatInr(assignment.cod_collected_paise)}`
                    : ''}
                </Kv>
              ) : null}
              <Kv label="Pack labels">{`${labelCount} ${labelCount === 1 ? 'label' : 'labels'}`}</Kv>
            </dl>
          </Card>

          <Card title="Payment">
            <dl data-testid="order-payment">
              {packs.length ? (
                packs.map((p) => (
                  <Kv key={p.id} label={p.name_snapshot}>
                    {formatInr(p.subtotal_paise)}
                  </Kv>
                ))
              ) : (
                <Kv label="Items total">{formatInr(order.subtotal_paise)}</Kv>
              )}
              {order.discount_paise > 0 ? (
                <Kv label="Discount">− {formatInr(order.discount_paise)}</Kv>
              ) : null}
              <Kv label="Delivery fee">{formatInr(order.delivery_fee_paise)}</Kv>
              <Kv label="Tax">
                {order.tax_configured
                  ? formatInr(order.tax_paise)
                  : `Prices ${order.tax_mode} of tax (not configured)`}
              </Kv>
              <Kv label="Total">{formatInr(order.total_paise)}</Kv>
              {order.fulfilment_adjustment_paise > 0 ? (
                <Kv label="Removed at packing">− {formatInr(order.fulfilment_adjustment_paise)}</Kv>
              ) : null}
              {order.wallet_paise > 0 ? (
                <Kv label="SAMKRUSHI wallet">{formatInr(order.wallet_paise)}</Kv>
              ) : null}
              <Kv label={!cod && paid && !walletOnly ? 'Paid online' : 'Payment'}>{paymentText}</Kv>
            </dl>
          </Card>

          <Card title="Timeline">
            <ol data-testid="order-history">
              {steps.map((step, index) => (
                <TimelineStep
                  key={step.id}
                  title={step.title}
                  sub={step.sub}
                  last={index === steps.length - 1}
                />
              ))}
            </ol>
          </Card>
        </div>
      </div>

      {payments ? (
        <div className="mt-4">
          <Card title="Payment records" description="Razorpay and checkout records for finance">
            <div className="grid gap-6 lg:grid-cols-2">
              {pay ? (
                <dl>
                  <Kv label="Razorpay order">{pay.provider_order_id ?? 'not created yet'}</Kv>
                  <Kv label="Razorpay payment">{pay.provider_payment_id ?? '—'}</Kv>
                  <Kv label="Expected">{formatInr(pay.amount_paise)}</Kv>
                  <Kv label="Captured">{formatInr(pay.captured_amount_paise)}</Kv>
                  <Kv label="Refunded">{formatInr(pay.refunded_amount_paise)}</Kv>
                  {pay.last_attempt_failed_at ? (
                    <Kv label="Last failed attempt">
                      {formatDateTimeIst(pay.last_attempt_failed_at)} ·{' '}
                      {pay.last_failure_reason ?? ''}
                    </Kv>
                  ) : null}
                </dl>
              ) : (
                <p className="text-sm text-ink-2">
                  {walletOnly
                    ? 'Paid from the SAMKRUSHI wallet — no online payment.'
                    : cod
                      ? 'Cash on delivery — no online payment.'
                      : 'No online payment.'}
                </p>
              )}
              <div>
                <h3 className="text-xs font-semibold text-ink-3 uppercase">Provider events</h3>
                <ul className="mt-1 space-y-1 text-xs" data-testid="payment-events">
                  {(events?.data ?? []).map((e) => (
                    <li key={e.id}>
                      {formatDateTimeIst(e.received_at)} · {e.event_type} ({e.source}) ·{' '}
                      <strong>{e.status}</strong>
                      {e.amount_paise !== null ? ` · ${formatInr(e.amount_paise)}` : ''}
                      {e.processing_note ? ` · ${e.processing_note}` : ''}
                    </li>
                  ))}
                </ul>
                <h3 className="mt-4 text-xs font-semibold text-ink-3 uppercase">
                  Checkout sessions
                </h3>
                <ul className="mt-1 space-y-1 text-xs">
                  {(sessions?.data ?? []).map((s) => (
                    <li key={s.id}>
                      {formatDateTimeIst(s.created_at)} ·{' '}
                      {s.opened_at
                        ? `opened ${formatDateTimeIst(s.opened_at)}`
                        : s.revoked_at
                          ? 'revoked / expired'
                          : `valid until ${formatDateTimeIst(s.expires_at)}`}
                    </li>
                  ))}
                </ul>
                {(exceptions?.data ?? []).length ? (
                  <>
                    <h3 className="mt-4 text-xs font-semibold text-ink-3 uppercase">
                      Payment exceptions
                    </h3>
                    <ul className="mt-1 space-y-1 text-xs">
                      {(exceptions?.data ?? []).map((e) => (
                        <li key={e.id}>
                          <PaymentExceptionBadge type={e.exception_type} /> {e.status} ·{' '}
                          {formatDateTimeIst(e.created_at)}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </div>
            </div>
          </Card>
        </div>
      ) : null}

      {payments && (refundRows.length || walletRows.length) ? (
        <div className="mt-4">
          <Card
            title="Refunds"
            description={
              walletRows.length
                ? 'To the card or UPI first; the rest of a refund, and the wallet part of an order not paid, back to the wallet at once'
                : undefined
            }
          >
            <Table caption="Refunds">
              <thead>
                <tr>
                  <Th>Requested</Th>
                  <Th>Amount</Th>
                  <Th>Status</Th>
                  <Th>Reason</Th>
                  <Th />
                </tr>
              </thead>
              <tbody data-testid="refunds">
                {refundRows.map((r) => (
                  <tr key={r.id}>
                    <Td className="text-xs">
                      {formatDateTimeIst(r.created_at)}
                      <span className="block text-ink-3">{r.source}</span>
                    </Td>
                    <Td className="tabular-nums">{formatInr(r.amount_paise)}</Td>
                    <Td>
                      <RefundStatusBadge status={r.status} />
                      {r.failure_reason ? (
                        <span className="block text-xs text-ink-3">{r.failure_reason}</span>
                      ) : null}
                    </Td>
                    <Td className="text-xs">{r.reason}</Td>
                    <Td>
                      {['requested', 'manual_review'].includes(r.status) ? (
                        <RetryRefundButton refundId={r.id} orderId={order.id} />
                      ) : null}
                    </Td>
                  </tr>
                ))}
                {walletRows.map((e) => (
                  <tr key={e.id} data-testid="wallet-refund">
                    <Td className="text-xs">
                      {formatDateTimeIst(e.created_at)}
                      <span className="block text-ink-3">wallet</span>
                    </Td>
                    <Td className="tabular-nums">{formatInr(e.amount_paise)}</Td>
                    <Td>
                      <Badge tone="success">
                        {e.kind === 'order_refund' ? 'In the wallet' : 'Given back'}
                      </Badge>
                    </Td>
                    <Td className="text-xs">
                      {e.reason ?? 'The order wasn’t paid; its wallet part came back'}
                    </Td>
                    <Td />
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </div>
      ) : null}
    </>
  );
}

/** A label and value row (design `kv`). */
function Kv({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-dashed border-line-2 py-2 text-[13px] last:border-b-0">
      <dt className="shrink-0 text-ink-2">{label}</dt>
      <dd className="min-w-0 text-right font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

/** One done step of the timeline (design `tstep`). */
function TimelineStep({ title, sub, last }: { title: string; sub: string; last: boolean }) {
  return (
    <li className="flex gap-3">
      <div className="flex flex-col items-center">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand text-white">
          <Icon name="check" size={12} strokeWidth={3} />
        </span>
        {last ? null : <span className="min-h-5 w-0.5 flex-1 bg-brand" />}
      </div>
      <div className={last ? undefined : 'pb-3'}>
        <p className="text-[13.5px] font-medium text-ink">{title}</p>
        <p className="text-[11.5px] text-ink-3">{sub}</p>
      </div>
    </li>
  );
}
