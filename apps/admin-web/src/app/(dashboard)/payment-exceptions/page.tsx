import { formatInr } from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import {
  Alert,
  buttonClass,
  EmptyState,
  formatDateTimeIst,
  PageHeader,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ResolvePaymentExceptionButton } from '../_payments/buttons';
import { PaymentExceptionBadge } from '../_payments/status';
import { PaymentsTabs } from '../section-tabs';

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
      'id, exception_type, status, order_id, provider_order_id, provider_payment_id, expected_amount_paise, received_amount_paise, currency_code, resolution, resolution_note, resolved_at, created_at, order:orders(order_number)',
    )
    .eq('status', status)
    .order('created_at', { ascending: false })
    .limit(200);

  return (
    <>
      <PageHeader
        title="Payment exceptions"
        description="Quarantined payment events. An open exception blocks automatic changes on its order. Every action is audited."
        actions={
          <>
            <Link
              href={'/payment-exceptions' as Route}
              className={buttonClass(status === 'open' ? 'primary' : 'secondary')}
            >
              Open
            </Link>
            <Link
              href={'/payment-exceptions?status=resolved' as Route}
              className={buttonClass(status === 'resolved' ? 'primary' : 'secondary')}
            >
              Resolved
            </Link>
          </>
        }
      />
      <PaymentsTabs active="exceptions" />
      {error ? (
        <Alert tone="danger">Payment exceptions could not be loaded. Reload the page.</Alert>
      ) : !data?.length ? (
        <EmptyState
          title={
            status === 'open' ? 'No open payment exceptions' : 'No resolved payment exceptions'
          }
        />
      ) : (
        <Table caption="Payment exceptions">
          <thead>
            <tr>
              <Th>Type</Th>
              <Th>Order</Th>
              <Th>Provider ids</Th>
              <Th>Expected / received</Th>
              <Th>Raised</Th>
              <Th>{status === 'open' ? '' : 'Resolution'}</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100" data-testid="payment-exceptions">
            {data.map((e) => {
              const order = e.order as { order_number: string } | null;
              return (
                <tr key={e.id}>
                  <Td className="max-w-xs">
                    <PaymentExceptionBadge type={e.exception_type} />
                    <span className="mt-1 block text-xs text-slate-600">
                      {HELP[e.exception_type]}
                    </span>
                  </Td>
                  <Td>
                    {e.order_id && order ? (
                      <Link
                        className="text-brand-700 hover:underline"
                        href={`/orders/${e.order_id}` as Route}
                      >
                        {order.order_number}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </Td>
                  <Td className="text-xs">
                    {e.provider_order_id ?? '—'}
                    <span className="block text-slate-500">{e.provider_payment_id ?? ''}</span>
                  </Td>
                  <Td className="text-xs tabular-nums">
                    {e.expected_amount_paise !== null ? formatInr(e.expected_amount_paise) : '—'} /{' '}
                    {e.received_amount_paise !== null ? formatInr(e.received_amount_paise) : '—'}{' '}
                    {e.currency_code ?? ''}
                  </Td>
                  <Td className="text-xs text-slate-500">{formatDateTimeIst(e.created_at)}</Td>
                  <Td>
                    {e.status === 'open' ? (
                      <ResolvePaymentExceptionButton id={e.id} type={e.exception_type} />
                    ) : (
                      <span className="text-xs">
                        {e.resolution} · {e.resolution_note}
                        <span className="block text-slate-500">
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
    </>
  );
}
