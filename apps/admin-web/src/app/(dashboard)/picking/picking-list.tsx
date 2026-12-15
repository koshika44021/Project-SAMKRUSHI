'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { PackChip } from '@/components/ui/marks';
import { Alert, Badge, cx, EmptyState } from '@/components/ui/primitives';
import type { PickingQueueOrder } from '@/lib/server/rpc-schemas';
import { PackingPanel } from './packing-panel';

/**
 * The right-hand column of Picking & packing (design m2-admin 08): the packing
 * panel of the selected order, then the slot's other orders to pack.
 */
export function PickingWorkspace({
  orders,
  selectedId,
  manage,
  hrefFor,
}: {
  orders: PickingQueueOrder[];
  selectedId: string | null;
  manage: boolean;
  /** Link to the page with another order selected. */
  hrefFor: Record<string, string>;
}) {
  const [notice, setNotice] = useState<string | null>(null);
  const selected = orders.find((o) => o.id === selectedId) ?? null;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {selected ? (
        <PackingPanel
          key={`${selected.id}-${selected.version}`}
          order={selected}
          manage={manage}
          onPacked={setNotice}
        />
      ) : (
        <EmptyState title="Nothing left to pack in this slot" />
      )}
      {orders.length ? (
        <section
          className="overflow-hidden rounded-2xl border border-line bg-white"
          aria-label="Orders to pack"
        >
          <header className="px-[18px] pt-4 pb-2">
            <h2 className="text-[15px] font-semibold text-ink">Orders to pack</h2>
            <p className="mt-0.5 text-xs text-ink-2">
              {orders.length} in this slot, in the order they were placed
            </p>
          </header>
          <ul data-testid="picking-queue">
            {orders.map((o) => {
              const on = o.id === selected?.id;
              return (
                <li key={o.id} className="border-t border-line">
                  <Link
                    href={(hrefFor[o.id] ?? '#') as Route}
                    aria-current={on ? 'true' : undefined}
                    className={cx(
                      'flex flex-wrap items-center gap-2 px-[18px] py-2.5',
                      on ? 'bg-tint' : 'hover:bg-surface',
                    )}
                    data-testid={`picking-order-${o.orderNumber}`}
                  >
                    <span className="text-[13px] font-semibold text-ink">{o.orderNumber}</span>
                    {o.customerName ? (
                      <span className="text-xs text-ink-2">{o.customerName}</span>
                    ) : null}
                    <span className="flex flex-wrap gap-1">
                      {o.packs.map((p) => (
                        <PackChip key={p.packType} name={p.name} count={p.itemCount} />
                      ))}
                    </span>
                    <span className="ml-auto">
                      <Badge tone={o.status === 'processing' ? 'active' : 'neutral'}>
                        {o.status === 'processing' ? 'Packing' : 'To pick'}
                      </Badge>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
