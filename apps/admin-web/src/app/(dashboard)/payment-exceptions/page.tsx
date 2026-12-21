import { formatInr } from '@samkrushi/shared';
import type { Metadata } from 'next';
import {
  Alert,
  Card,
  EmptyState,
  formatDateTimeIst,
  PageHeader,
  Segmented,
  Table,
  Td,
  Th,
  Toolbar,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ResolvePaymentExceptionButton } from '../_payments/buttons';
import { PayableLink } from '../_payments/payable-link';
import { PaymentExceptionBadge } from '../_payments/status';
import { PAYMENTS_DESCRIPTION, PAYMENTS_TITLE, PaymentsTabs } from '../section-tabs';

export const metadata: Metadata = { title: 'Payment exceptions' };

const HELP: Record<string, string> = {
  amount_mismatch:
    'Razorpay reported a different amount than the order total. Check the payment, then refund it or resolve.',
  currency_mismatch: 'The payment currency is not INR. Refund it or resolve.',
  unknown_provider_order:
    'A captured payment for a Razorpay order SAMKRUSHI does not know. Check the Razorpay dashboard.',
  capture_after_release:
    'The customer paid after the hold expired. Re-reserve if stock and slot allow, otherwise refund.',
  duplicate_capture:
    'A second payment was captured for one order. Refund the extra payment in the Razorpay dashboard, then resolve.',
  refund_mismatch: 'A refund event does not match our refund record. Check the Razorpay dashboard.',
  invalid_event:
    'A verified event could not be applied. Check the order and the Razorpay dashboard.',
};

/** Payment exception / quarantine queue (master §13.2): finance and super_admin. */
export default async function PaymentExceptionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireCapability('managePayments');
  const raw = await searchParams;
  const status = raw.status === 'resolved' ? 'resolved' : 'open';
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('payment_exceptions')
    .select(
      'id, exception_type, status, order_id, milk_booking_id, provider_order_id, provider_payment_id, expected_amount_paise, received_amount_paise, currency_code, resolution, resolution_note, resolved_at, created_at, order:orders(order_number), booking:milk_bookings(booking_number)',
    )
    .eq('status', status)
    .order('created_at', { ascending: false })
    .limit(200);

  return (
    <>
      <PageHeader
        title={PAYMENTS_TITLE}
        breadcrumb={[
          { label: 'Finance' },
          { label: 'Payments & refunds' },
          { label: 'Payment exceptions' },
        ]}
        description={PAYMENTS_DESCRIPTION}
      />
      <PaymentsTabs active="exceptions" />
      <Card flush>
        <Toolbar>
          <Segmented
            label="Exception status"
            items={[
              { href: '/payment-exceptions', label: 'Open', active: status === 'open' },
              {
                href: '/payment-exceptions?status=resolved',
                label: 'Resolved',
                active: status === 'resolved',
              },
            ]}
          />
          <span className="text-[12.5px] text-ink-2">
            Quarantined payment events. An open exception blocks automatic changes on its order or
            milk booking.
          </span>
        </Toolbar>
        {error ? (
          <div className="p-4">
            <Alert tone="danger">Payment exceptions could not be loaded. Reload the page.</Alert>
          </div>
        ) : !data?.length ? (
          <div className="p-4">
            <EmptyState
              title={
                status === 'open' ? 'No open payment exceptions' : 'No resolved payment exceptions'
              }
            />
          </div>
        ) : (
          <Table caption="Payment exceptions" bare>
            <thead>
              <tr>
                <Th>Type</Th>
                <Th>Order or booking</Th>
                <Th>Provider ids</Th>
                <Th>Expected / received</Th>
                <Th>Raised</Th>
                <Th>{status === 'open' ? '' : 'Resolution'}</Th>
              </tr>
            </thead>
            <tbody data-testid="payment-exceptions">
              {data.map((e) => {
                const order = e.order as { order_number: string } | null;
                const booking = e.booking as { booking_number: string } | null;
                return (
                  <tr key={e.id}>
                    <Td className="max-w-xs">
                      <PaymentExceptionBadge type={e.exception_type} />
                      <span className="mt-1 block text-xs text-ink-2">
                        {HELP[e.exception_type]}
                      </span>
                    </Td>
                    <Td>
                      <PayableLink
                        orderId={e.order_id}
                        orderNumber={order?.order_number ?? null}
                        bookingNumber={booking?.booking_number ?? null}
                      />
                    </Td>
                    <Td className="text-xs">
                      {e.provider_order_id ?? '—'}
                      <span className="block text-ink-3">{e.provider_payment_id ?? ''}</span>
                    </Td>
                    <Td className="text-xs tabular-nums">
                      {e.expected_amount_paise !== null ? formatInr(e.expected_amount_paise) : '—'}{' '}
                      /{' '}
                      {e.received_amount_paise !== null ? formatInr(e.received_amount_paise) : '—'}{' '}
                      {e.currency_code ?? ''}
                    </Td>
                    <Td className="text-xs text-ink-3">{formatDateTimeIst(e.created_at)}</Td>
                    <Td>
                      {e.status === 'open' ? (
                        <ResolvePaymentExceptionButton
                          id={e.id}
                          type={e.exception_type}
                          milkBooking={e.milk_booking_id !== null}
                        />
                      ) : (
                        <span className="text-xs">
                          {e.resolution} · {e.resolution_note}
                          <span className="block text-ink-3">
                            {formatDateTimeIst(e.resolved_at)}
                          </span>
                        </span>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
