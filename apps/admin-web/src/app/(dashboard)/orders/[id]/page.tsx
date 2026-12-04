import {
  CANCELLATION_REASON_LABELS,
  type CancellationReasonCode,
  formatBusinessDate,
  formatInr,
  ORDER_STATUS_LABELS,
  type OrderStatus,
  PAYMENT_STATUS_LABELS,
  type PaymentStatus,
  SUPPORT_STAFF_STATUS_LABELS,
  SUPPORT_TOPIC_LABELS,
  type SupportTicketStatus,
  type SupportTopic,
} from '@samkrushi/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  Alert,
  Card,
  formatDateTimeIst,
  PageHeader,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { can, requireCapability } from '@/lib/auth/session';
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

export const metadata: Metadata = { title: 'Order' };

/**
 * Order detail (WEB_ADMIN §12, §15): immutable snapshots, price breakdown,
 * status history, payment + provider events, sessions, refunds and
 * exceptions. Status changes only through the workflow actions.
 */
export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireCapability('viewOrders');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createSupabaseServerClient();
  const { data: order } = await supabase
    .from('orders')
    .select(
      'id, order_number, status, payment_status, payment_method, subtotal_paise, discount_paise, delivery_fee_paise, tax_paise, tax_mode, tax_configured, total_paise, delivery_date, slot_starts_at, slot_ends_at, shipping_address_snapshot, reservation_expires_at, placed_at, confirmed_at, cancelled_at, cancellation_reason, policy_versions, version',
    )
    .eq('id', id)
    .maybeSingle();
  if (!order) notFound();

  const payments = can(session, 'managePayments');
  const [{ data: assignments }, { data: packing }, { data: cancellationRequests }, tickets] =
    await Promise.all([
      supabase
        .from('delivery_assignments')
        .select(
          'id, status, rider_user_id, cod_due_paise, cod_collected_paise, failed_reason, assigned_at, delivered_at',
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
            .select('id, ticket_number, topic, status, created_at')
            .eq('order_id', id)
            .order('created_at')
        : null,
    ]);
  const [items, history, payment, events, refunds, exceptions, sessions] = await Promise.all([
    supabase
      .from('order_items')
      .select(
        'line_number, product_name_snapshot, sku_label_snapshot, sku_code_snapshot, quantity, unit_price_paise, line_total_paise',
      )
      .eq('order_id', id)
      .order('line_number'),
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
  ]);

  const address = order.shipping_address_snapshot as Record<string, string | null>;
  const pay = payment?.data;
  const refundRows = refunds?.data ?? [];
  const refundable = pay
    ? pay.captured_amount_paise -
      refundRows
        .filter((r) => !['failed', 'cancelled'].includes(r.status))
        .reduce((s, r) => s + r.amount_paise, 0)
    : 0;
  // Mirrors order.cancellation_policy staffCancellableStatuses (decision 42); the RPC re-checks.
  const cancellable = ['pending_payment', 'confirmed', 'processing', 'packed'].includes(
    order.status,
  );
  const openRequest = (cancellationRequests ?? []).find((r) => r.status === 'requested');
  const lastRequest = (cancellationRequests ?? [])[0];

  return (
    <>
      <PageHeader
        title={order.order_number}
        breadcrumb={[{ label: 'Orders', href: '/orders' }, { label: order.order_number }]}
        description={`Placed ${formatDateTimeIst(order.placed_at)}`}
        actions={
          <>
            {cancellable && can(session, 'manageOrders') ? (
              <CancelOrderButton
                orderId={order.id}
                version={order.version}
                paid={order.payment_status === 'captured'}
              />
            ) : null}
            {payments && refundable > 0 ? (
              <RefundButton orderId={order.id} refundablePaise={refundable} />
            ) : null}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2" data-testid="order-status">
        <OrderStatusBadge status={order.status} />
        <PaymentStatusBadge status={order.payment_status} />
        {order.status === 'pending_payment' && order.reservation_expires_at ? (
          <span className="text-xs text-slate-600">
            Hold until {formatDateTimeIst(order.reservation_expires_at)}
          </span>
        ) : null}
      </div>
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
                />
              </div>
            ) : null}
          </Alert>
        </div>
      ) : null}
      {tickets?.data?.length ? (
        <div className="mb-4">
          <Alert tone="info" title="Support tickets">
            <ul className="space-y-1">
              {tickets.data.map((t) => (
                <li key={t.id}>
                  <a className="text-brand-700 hover:underline" href={`/support?ticket=${t.id}`}>
                    {t.ticket_number}
                  </a>{' '}
                  · {SUPPORT_TOPIC_LABELS[t.topic as SupportTopic]} ·{' '}
                  {SUPPORT_STAFF_STATUS_LABELS[t.status as SupportTicketStatus]}
                </li>
              ))}
            </ul>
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

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Items" className="lg:col-span-2">
          <Table caption="Order items">
            <thead>
              <tr>
                <Th>Item</Th>
                <Th className="text-right">Qty</Th>
                <Th className="text-right">Price</Th>
                <Th className="text-right">Total</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(items.data ?? []).map((i) => (
                <tr key={i.line_number}>
                  <Td>
                    {i.product_name_snapshot}
                    <span className="block text-xs text-slate-500">
                      {i.sku_label_snapshot} · {i.sku_code_snapshot}
                    </span>
                  </Td>
                  <Td className="text-right">{i.quantity}</Td>
                  <Td className="text-right tabular-nums">{formatInr(i.unit_price_paise)}</Td>
                  <Td className="text-right tabular-nums">{formatInr(i.line_total_paise)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <dl className="mt-3 space-y-1 text-sm">
            <Row label="Items total" value={formatInr(order.subtotal_paise)} />
            {order.discount_paise > 0 ? (
              <Row label="Discount" value={`− ${formatInr(order.discount_paise)}`} />
            ) : null}
            <Row label="Delivery fee" value={formatInr(order.delivery_fee_paise)} />
            <Row
              label="Tax"
              value={
                order.tax_configured
                  ? formatInr(order.tax_paise)
                  : `Prices ${order.tax_mode} of tax (not configured)`
              }
            />
            <Row label="Total" value={formatInr(order.total_paise)} strong />
          </dl>
        </Card>
        <Card title="Delivery">
          <p className="text-sm font-medium">
            {formatBusinessDate(order.delivery_date)}, {order.slot_starts_at.slice(0, 5)}–
            {order.slot_ends_at.slice(0, 5)}
          </p>
          <p className="mt-2 text-sm">
            {address.recipientName} · {address.contactPhone}
            <br />
            {address.line1}
            {address.line2 ? `, ${address.line2}` : ''}
            {address.landmark ? ` (${address.landmark})` : ''}
            <br />
            {address.locality}, {address.city}, {address.state} {address.pinCode}
          </p>
          <h3 className="mt-4 text-xs font-semibold text-slate-500 uppercase">Fulfilment</h3>
          <ul className="mt-1 space-y-1 text-xs" data-testid="order-fulfilment">
            {packing?.length ? (
              <li>
                Packed{' '}
                {(packing ?? []).reduce((sum, p) => sum + p.shortfall_paise, 0) > 0
                  ? `short (${formatInr((packing ?? []).reduce((sum, p) => sum + p.shortfall_paise, 0))} removed, no substitution)`
                  : 'in full'}
              </li>
            ) : (
              <li>Not packed yet</li>
            )}
            {(assignments ?? []).map((a) => (
              <li key={a.id}>
                Rider assignment · {a.status.replace(/_/g, ' ')} ·{' '}
                {formatDateTimeIst(a.assigned_at)}
                {a.cod_due_paise > 0
                  ? ` · COD ${formatInr(a.cod_due_paise)}${a.cod_collected_paise !== null ? ` (collected ${formatInr(a.cod_collected_paise)})` : ''}`
                  : ''}
                {a.failed_reason ? ` · ${a.failed_reason}` : ''}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Status history">
          <ol className="space-y-2 text-sm" data-testid="order-history">
            {(history.data ?? []).map((h) => (
              <li key={h.id}>
                <span className="font-medium">
                  {ORDER_STATUS_LABELS[h.new_status as OrderStatus]} ·{' '}
                  {PAYMENT_STATUS_LABELS[h.new_payment_status as PaymentStatus]}
                </span>
                <span className="block text-xs text-slate-500">
                  {formatDateTimeIst(h.created_at)} · {h.source.replace('_', ' ')}
                  {h.reason ? ` · ${h.reason}` : ''}
                </span>
              </li>
            ))}
          </ol>
        </Card>
        {payments ? (
          <Card title="Payment">
            {pay ? (
              <dl className="space-y-1 text-sm">
                <Row label="Razorpay order" value={pay.provider_order_id ?? 'not created yet'} />
                <Row label="Razorpay payment" value={pay.provider_payment_id ?? '—'} />
                <Row label="Expected" value={formatInr(pay.amount_paise)} />
                <Row label="Captured" value={formatInr(pay.captured_amount_paise)} />
                <Row label="Refunded" value={formatInr(pay.refunded_amount_paise)} />
                {pay.last_attempt_failed_at ? (
                  <Row
                    label="Last failed attempt"
                    value={`${formatDateTimeIst(pay.last_attempt_failed_at)} · ${pay.last_failure_reason ?? ''}`}
                  />
                ) : null}
              </dl>
            ) : (
              <p className="text-sm text-slate-600">Cash on delivery — no online payment.</p>
            )}
            <h3 className="mt-4 text-xs font-semibold text-slate-500 uppercase">Provider events</h3>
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
            <h3 className="mt-4 text-xs font-semibold text-slate-500 uppercase">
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
                <h3 className="mt-4 text-xs font-semibold text-slate-500 uppercase">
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
          </Card>
        ) : null}
      </div>

      {payments && refundRows.length ? (
        <div className="mt-4">
          <Card title="Refunds">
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
              <tbody className="divide-y divide-slate-100" data-testid="refunds">
                {refundRows.map((r) => (
                  <tr key={r.id}>
                    <Td className="text-xs">
                      {formatDateTimeIst(r.created_at)}
                      <span className="block text-slate-500">{r.source}</span>
                    </Td>
                    <Td className="tabular-nums">{formatInr(r.amount_paise)}</Td>
                    <Td>
                      <RefundStatusBadge status={r.status} />
                      {r.failure_reason ? (
                        <span className="block text-xs text-slate-500">{r.failure_reason}</span>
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
              </tbody>
            </Table>
          </Card>
        </div>
      ) : null}
    </>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-slate-600">{label}</dt>
      <dd className={strong ? 'font-semibold tabular-nums' : 'tabular-nums'}>{value}</dd>
    </div>
  );
}
