import { addBusinessDays, formatBusinessDate, toBusinessDate } from '@samkrushi/shared';
import type { Metadata } from 'next';
import { BusinessDatePicker } from '@/components/business-date-picker';
import { Alert, EmptyState, PageHeader } from '@/components/ui/primitives';
import { can, requireCapability } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { PickingList, type PickingOrder } from './picking-list';

export const metadata: Metadata = { title: 'Picking & packing' };

/**
 * Picking & packing (WEB_ADMIN §13, ADR-0015) for a delivery date (default:
 * tomorrow, the early-morning delivery). Packing consumes stock; only packed
 * orders reach the dispatch board.
 */
export default async function PickingPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const session = await requireCapability('viewPicking');
  const today = toBusinessDate(new Date());
  const raw = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw.date ?? '')
    ? (raw.date as string)
    : addBusinessDays(today, 1);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_picking_queue', { p_date: date });
  const orders = (data ?? []) as unknown as PickingOrder[];

  return (
    <>
      <PageHeader
        title="Picking & packing"
        breadcrumb={[{ label: 'Orders' }, { label: 'Picking & packing' }]}
        description={`Delivery ${formatBusinessDate(date)} · ${orders.length} order${orders.length === 1 ? '' : 's'} to pack. No substitutions: items you can't pack are removed and refunded.`}
      />
      <BusinessDatePicker selected={date} today={today} />
      {error ? (
        <Alert tone="danger">The picking queue could not be loaded. Reload the page.</Alert>
      ) : orders.length === 0 ? (
        <EmptyState title="Nothing to pick for this date" />
      ) : (
        <PickingList orders={orders} manage={can(session, 'managePicking')} />
      )}
    </>
  );
}
