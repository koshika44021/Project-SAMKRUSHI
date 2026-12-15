import { addBusinessDays, toBusinessDate } from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { z } from 'zod';
import { Alert, buttonClass, EmptyState, Table, Td, Th } from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { formatBusinessDay } from '@/lib/format';
import { packingProgressSchema, packLabelsSchema } from '@/lib/server/rpc-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { neededText, slotLabel } from '../format';
import { PrintButton } from './print-button';

export const metadata: Metadata = { title: 'Print · Picking & packing' };

/**
 * Print views of Picking & packing (ADR-0021 §6; design m2-admin 08): the pick
 * list of a slot, or one label per pack (order number, customer, area, pack
 * name, "n of N", item count) for a slot or one order. The dashboard frame
 * doesn't print.
 */
export default async function PickingPrintPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; slot?: string; kind?: string; order?: string }>;
}) {
  const raw = await searchParams;
  const labels = raw.kind === 'labels';
  // Labels carry the customer's name: only the staff who pack print them.
  await requireCapability(labels ? 'managePicking' : 'viewPicking');
  const today = toBusinessDate(new Date());
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw.date ?? '')
    ? (raw.date as string)
    : addBusinessDays(today, 1);
  const order = z.uuid().safeParse(raw.order).success ? (raw.order as string) : null;
  const slot = /^\d{2}:\d{2}-\d{2}:\d{2}$/.test(raw.slot ?? '') ? (raw.slot as string) : null;
  const back = `/picking?${new URLSearchParams({ date, ...(slot ? { slot } : {}) }).toString()}`;
  const supabase = await createSupabaseServerClient();

  const toolbar = (title: string, count: string, button: string) => (
    <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
      <Link
        href={(order ? `/orders/${order}` : back) as Route}
        className={buttonClass('secondary')}
      >
        Back
      </Link>
      <div className="min-w-0 flex-1">
        <h1 className="text-xl font-bold text-ink">{title}</h1>
        <p className="text-[12.5px] text-ink-2">{count}</p>
      </div>
      <PrintButton label={button} />
    </div>
  );

  if (labels) {
    const { data, error } = order
      ? await supabase.rpc('admin_pack_labels', { p_order_id: order })
      : await supabase.rpc('admin_pack_labels', {
          p_date: date,
          ...(slot ? { p_slot: slot } : {}),
        });
    const parsed = packLabelsSchema.safeParse(data);
    const rows = parsed.success ? parsed.data : [];
    return (
      <>
        {toolbar(
          'Pack labels',
          `${formatBusinessDay(rows[0]?.deliveryDate ?? date)}${slot ? ` · ${slotLabel(slot)}` : ''} · ${rows.length} ${rows.length === 1 ? 'label' : 'labels'}`,
          'Print labels',
        )}
        {error || !parsed.success ? (
          <Alert tone="danger">The labels could not be loaded. Reload the page.</Alert>
        ) : rows.length === 0 ? (
          <EmptyState title="No packs to label" />
        ) : (
          <ol
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 print:grid-cols-3 print:gap-2"
            data-testid="pack-labels"
          >
            {rows.map((label) => (
              <li
                key={`${label.orderId}-${label.position}`}
                className="break-inside-avoid rounded-xl border-2 border-ink p-3.5 print:rounded-none"
                data-testid={`pack-label-${label.orderNumber}-${label.position}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-lg leading-6 font-bold text-ink">{label.orderNumber}</p>
                  <p className="text-right text-[13px] font-bold text-ink">
                    {label.position} of {label.packCount}
                  </p>
                </div>
                <p className="mt-1 text-[15px] font-semibold text-ink">
                  {label.packName ?? 'Order'}
                </p>
                <p className="text-[12.5px] text-ink-2">
                  {label.itemCount} {label.itemCount === 1 ? 'item' : 'items'} ·{' '}
                  {formatBusinessDay(label.deliveryDate)}, {slotLabel(label.slot)}
                </p>
                <p className="mt-2 border-t border-dashed border-ink/30 pt-2 text-[13px] font-semibold text-ink">
                  {label.customerName ?? '—'}
                </p>
                <p className="text-[12.5px] text-ink-2">{label.locality ?? ''}</p>
              </li>
            ))}
          </ol>
        )}
      </>
    );
  }

  const { data, error } = await supabase.rpc('admin_packing_progress', { p_date: date });
  const parsed = packingProgressSchema.safeParse(data);
  const current = parsed.success
    ? (parsed.data.find((s) => s.slot === slot) ?? parsed.data[0])
    : undefined;
  return (
    <>
      {toolbar(
        `Pick list${current ? ` · ${slotLabel(current.slot)}` : ''}`,
        `${formatBusinessDay(date)}${current ? ` · ${current.packs} packs in ${current.orders} orders` : ''}`,
        'Print pick list',
      )}
      {error || !parsed.success ? (
        <Alert tone="danger">The pick list could not be loaded. Reload the page.</Alert>
      ) : !current ? (
        <EmptyState title="Nothing to pick for this date" />
      ) : (
        <Table caption="Pick list">
          <thead>
            <tr>
              <Th>Product</Th>
              <Th className="text-right">Needed</Th>
              <Th className="text-right">Packs</Th>
              <Th>Batch</Th>
              <Th>Picked</Th>
            </tr>
          </thead>
          <tbody data-testid="pick-list-print">
            {current.products.map((p) => (
              <tr key={p.productId}>
                <Td className="font-semibold">{p.productName}</Td>
                <Td className="text-right font-semibold whitespace-nowrap tabular-nums">
                  {neededText(p)}
                </Td>
                <Td className="text-right tabular-nums">{p.packs}</Td>
                <Td className="font-mono text-xs">{p.batches.join(', ') || '—'}</Td>
                <Td>
                  <span className="inline-block size-5 rounded border-2 border-ink/40" />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
