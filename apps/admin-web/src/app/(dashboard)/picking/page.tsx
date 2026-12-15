import { addBusinessDays, toBusinessDate } from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { BusinessDatePicker } from '@/components/business-date-picker';
import { Icon } from '@/components/ui/icons';
import { ProductThumb } from '@/components/ui/product-thumb';
import {
  Alert,
  buttonClass,
  EmptyState,
  Kpi,
  PageHeader,
  ProgressBar,
  Segmented,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { can, requireCapability } from '@/lib/auth/session';
import { formatBusinessDay } from '@/lib/format';
import { packingProgressSchema, pickingQueueSchema } from '@/lib/server/rpc-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { neededText, pickedPercent, slotLabel } from './format';
import { PickingWorkspace } from './picking-list';

export const metadata: Metadata = { title: 'Picking & packing' };

const TIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
});

/**
 * Picking & packing (WEB_ADMIN §13, ADR-0015, ADR-0021 §6; design m2-admin 08)
 * for a delivery date (default: tomorrow) and slot: the pick list totals each
 * product across the slot's packs; the packing panel packs one order, pack by
 * pack, each with its label. Packing consumes stock; only packed orders reach
 * the dispatch board.
 */
export default async function PickingPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; slot?: string; order?: string }>;
}) {
  const session = await requireCapability('viewPicking');
  const manage = can(session, 'managePicking');
  const today = toBusinessDate(new Date());
  const raw = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw.date ?? '')
    ? (raw.date as string)
    : addBusinessDays(today, 1);
  const supabase = await createSupabaseServerClient();
  const [queueResult, progressResult] = await Promise.all([
    supabase.rpc('admin_picking_queue', { p_date: date }),
    supabase.rpc('admin_packing_progress', { p_date: date }),
  ]);
  const queue = pickingQueueSchema.safeParse(queueResult.data);
  const progress = packingProgressSchema.safeParse(progressResult.data);
  const failed = Boolean(queueResult.error || progressResult.error) || !queue.success;
  const slots = progress.success ? progress.data : [];
  // The requested slot, else the first with orders to pack, else the first.
  const slot =
    slots.find((s) => s.slot === raw.slot) ?? slots.find((s) => s.toPackOrders > 0) ?? slots[0];
  const orders = (queue.success ? queue.data : []).filter((o) => !slot || o.slot === slot.slot);
  const selected = orders.find((o) => o.id === raw.order) ?? orders[0] ?? null;

  const href = (changes: { slot?: string; order?: string; path?: string }) => {
    const params = new URLSearchParams({ date });
    const slotKey = changes.slot ?? slot?.slot;
    if (slotKey) params.set('slot', slotKey);
    if (changes.order) params.set('order', changes.order);
    return `${changes.path ?? '/picking'}?${params.toString()}`;
  };
  const orderLinks = Object.fromEntries(orders.map((o) => [o.id, href({ order: o.id })]));

  return (
    <>
      <PageHeader
        title="Picking & packing"
        breadcrumb={[{ label: 'Orders' }, { label: 'Picking & packing' }]}
        description={`${formatBusinessDay(date)} · pick by product, then pack each pack separately and stick its label.`}
        actions={
          <>
            {slots.length > 1 ? (
              <Segmented
                label="Delivery slot"
                items={slots.map((s) => ({
                  href: href({ slot: s.slot }),
                  label: `${slotLabel(s.slot)} · ${s.orders} ${s.orders === 1 ? 'order' : 'orders'}`,
                  active: s.slot === slot?.slot,
                }))}
              />
            ) : null}
            {slot ? (
              <>
                <Link
                  href={href({ path: '/picking/print' }) as Route}
                  className={buttonClass('secondary')}
                >
                  <Icon name="printer" size={17} />
                  Pick list
                </Link>
                {manage ? (
                  <Link
                    href={`${href({ path: '/picking/print' })}&kind=labels` as Route}
                    className={buttonClass('dark')}
                  >
                    <Icon name="tag" size={17} />
                    Pack labels
                  </Link>
                ) : null}
              </>
            ) : null}
          </>
        }
      />
      <BusinessDatePicker selected={date} today={today} />
      {failed ? (
        <Alert tone="danger">The picking queue could not be loaded. Reload the page.</Alert>
      ) : !slot ? (
        <EmptyState title="Nothing to pick for this date" />
      ) : (
        <>
          <div className="mb-4 grid gap-4 sm:grid-cols-3" data-testid="packing-kpis">
            <Kpi
              label="Packs to pack"
              icon="package"
              value={slot.packs}
              note={`${slot.orders} ${slot.orders === 1 ? 'order' : 'orders'} in this slot`}
              testId="kpi-packs"
            />
            <Kpi
              label="Packed"
              icon="check"
              value={slot.packedPacks}
              unit={`of ${slot.packs}`}
              note={
                slot.startedAt ? `Started ${TIME.format(new Date(slot.startedAt))}` : 'Not started'
              }
              testId="kpi-packed"
            />
            <Kpi
              label="Short packs"
              icon="alert"
              value={slot.shortPacks}
              note="Refunds raised automatically"
              testId="kpi-short"
            />
          </div>
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            <section
              className="overflow-hidden rounded-2xl border border-line bg-white"
              aria-label="Pick list"
            >
              <header className="px-[18px] pt-4 pb-3">
                <h2 className="text-[15px] font-semibold text-ink">
                  Pick list · {slotLabel(slot.slot)}
                </h2>
                <p className="mt-0.5 text-xs text-ink-2">Totals across all packs in the slot</p>
              </header>
              <Table caption={`Pick list for ${slotLabel(slot.slot)}`} bare>
                <thead>
                  <tr>
                    <Th>Product</Th>
                    <Th className="text-right">Needed</Th>
                    <Th>Batch</Th>
                    <Th>Packed</Th>
                  </tr>
                </thead>
                <tbody data-testid="pick-list">
                  {slot.products.map((p) => {
                    const pct = pickedPercent(p);
                    return (
                      <tr key={p.productId}>
                        <Td>
                          <span className="flex items-center gap-3">
                            <ProductThumb imageKey={p.imageKey} name={p.productName} />
                            <span className="min-w-0">
                              <span className="block font-semibold">{p.productName}</span>
                              <span className="block text-[11.5px] text-ink-3">
                                In {p.packs} {p.packs === 1 ? 'pack' : 'packs'}
                              </span>
                            </span>
                          </span>
                        </Td>
                        <Td className="text-right font-semibold whitespace-nowrap tabular-nums">
                          {neededText(p)}
                        </Td>
                        <Td className="font-mono text-xs font-semibold text-ink-2">
                          {p.batches.length ? p.batches.join(', ') : '—'}
                        </Td>
                        <Td>
                          <span className="flex w-[160px] items-center gap-2.5">
                            <span className="flex-1">
                              <ProgressBar value={pct} label={`${p.productName}: ${pct}% packed`} />
                            </span>
                            <span className="w-9 text-right text-xs text-ink-3 tabular-nums">
                              {pct}%
                            </span>
                          </span>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </section>
            <PickingWorkspace
              orders={orders}
              selectedId={selected?.id ?? null}
              manage={manage}
              hrefFor={orderLinks}
            />
          </div>
        </>
      )}
    </>
  );
}
