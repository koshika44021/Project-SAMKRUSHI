import { type CodRiderDay, formatInr } from '@samkrushi/shared';
import type { Metadata } from 'next';
import { BusinessDatePicker } from '@/components/business-date-picker';
import {
  Alert,
  Badge,
  EmptyState,
  formatDateTimeIst,
  PageHeader,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { can, requireCapability } from '@/lib/auth/session';
import { resolveBusinessDate } from '@/lib/server/business-date';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { CloseDayButton, RecordDepositButton } from './forms';
import { PAYMENTS_DESCRIPTION, PAYMENTS_TITLE, PaymentsTabs } from '../section-tabs';

export const metadata: Metadata = { title: 'COD cash' };

/**
 * COD reconciliation per rider and delivery day (decision 47): cash the
 * riders collected at the door vs cash handed in. Finance records deposits
 * and closes the day; a difference needs a reason. Dispatch reads.
 */
export default async function CodPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const session = await requireCapability('viewCod');
  const { selected: date, today } = resolveBusinessDate((await searchParams).date);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_cod_reconciliation', { p_date: date });
  const riders = ((data as { riders?: CodRiderDay[] } | null)?.riders ?? []) as CodRiderDay[];
  const manage = can(session, 'manageCod');
  const totals = riders.reduce(
    (t, r) => ({
      collected: t.collected + r.collectedPaise,
      deposited: t.deposited + r.depositedPaise,
    }),
    { collected: 0, deposited: 0 },
  );

  return (
    <>
      <PageHeader
        title={PAYMENTS_TITLE}
        breadcrumb={[{ label: 'Finance' }, { label: 'Payments & refunds' }, { label: 'COD cash' }]}
        description={PAYMENTS_DESCRIPTION}
      />
      <PaymentsTabs active="cod" />
      <p className="mb-3 text-[13px] text-ink-2">
        Cash collected by riders on deliveries of the day, against cash handed in to finance.
      </p>
      <BusinessDatePicker selected={date} today={today} />
      {error ? (
        <Alert tone="danger">COD cash could not be loaded. Reload the page.</Alert>
      ) : !riders.length ? (
        <EmptyState title="No cash on delivery this day">
          Riders who collect cash appear here.
        </EmptyState>
      ) : (
        <>
          <p className="mb-3 text-sm text-ink-2">
            Collected <strong>{formatInr(totals.collected)}</strong> · deposited{' '}
            <strong>{formatInr(totals.deposited)}</strong>
          </p>
          <Table caption="COD cash per rider">
            <thead>
              <tr>
                <Th>Rider</Th>
                <Th className="text-right">Deliveries</Th>
                <Th className="text-right">Collected</Th>
                <Th className="text-right">Deposited</Th>
                <Th className="text-right">Difference</Th>
                <Th>Status</Th>
                <Th />
              </tr>
            </thead>
            <tbody data-testid="cod-riders">
              {riders.map((r) => (
                <tr key={r.riderUserId}>
                  <Td>
                    {r.name ?? 'Rider'}
                    {r.deposits.length ? (
                      <ul className="mt-1 text-xs text-ink-3">
                        {r.deposits.map((d) => (
                          <li key={d.id}>
                            {formatInr(d.amountPaise)} · {formatDateTimeIst(d.createdAt)}
                            {d.note ? ` · ${d.note}` : ''}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </Td>
                  <Td className="text-right">{r.deliveries}</Td>
                  <Td className="text-right tabular-nums">{formatInr(r.collectedPaise)}</Td>
                  <Td className="text-right tabular-nums">{formatInr(r.depositedPaise)}</Td>
                  <Td
                    className={`text-right tabular-nums ${r.variancePaise < 0 ? 'text-brand-deep' : ''}`}
                  >
                    {formatInr(r.variancePaise)}
                  </Td>
                  <Td>
                    {r.closure ? (
                      <>
                        <Badge tone={r.closure.variancePaise === 0 ? 'success' : 'warning'}>
                          Closed
                        </Badge>
                        {r.closure.varianceReason ? (
                          <span className="block text-xs text-ink-3">
                            {r.closure.varianceReason}
                          </span>
                        ) : null}
                      </>
                    ) : (
                      <Badge tone={r.variancePaise === 0 ? 'success' : 'warning'}>
                        {r.variancePaise === 0 ? 'Matches' : 'Open'}
                      </Badge>
                    )}
                  </Td>
                  <Td>
                    {manage && !r.closure ? (
                      <div className="flex gap-2">
                        <RecordDepositButton
                          riderUserId={r.riderUserId}
                          riderName={r.name ?? 'rider'}
                          date={date}
                        />
                        <CloseDayButton
                          riderUserId={r.riderUserId}
                          riderName={r.name ?? 'rider'}
                          date={date}
                          variancePaise={r.variancePaise}
                        />
                      </div>
                    ) : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      )}
    </>
  );
}
