'use client';

import { formatInr } from '@samkrushi/shared';
import { useState } from 'react';
import { Icon } from '@/components/ui/icons';
import { CheckMark } from '@/components/ui/marks';
import { ProductThumb } from '@/components/ui/product-thumb';
import { Alert, Badge, cx } from '@/components/ui/primitives';
import type { PickingQueueOrder } from '@/lib/server/rpc-schemas';
import { PackOrderButton, StartPickingButton } from '../_fulfilment/buttons';
import { itemsText } from './format';

type Line = PickingQueueOrder['lines'][number];

/**
 * The packing panel (design m2-admin 08): one section per pack with its label
 * number, and a tick per line. Unticking a line opens its packed quantity; what
 * isn't packed is removed and refunded (no substitution). Packing still goes
 * through `admin_pack_order` per order item (ADR-0021 §6).
 */
export function PackingPanel({
  order,
  manage,
  onPacked,
}: {
  order: PickingQueueOrder;
  manage: boolean;
  onPacked?: (message: string) => void;
}) {
  const [packed, setPacked] = useState<Record<string, number>>(() =>
    Object.fromEntries(order.lines.map((l) => [l.orderItemId, l.quantity])),
  );
  const sections = order.packs.length
    ? order.packs.map((pack) => ({
        key: pack.packType,
        name: pack.name,
        label: `${itemsText(pack.itemCount)} · label ${pack.position} of ${order.packs.length}`,
        lines: order.lines.filter((l) => l.packType === pack.packType),
      }))
    : [{ key: 'items', name: 'Items', label: itemsText(order.lines.length), lines: order.lines }];
  const shortOf = (l: Line) => l.quantity - (packed[l.orderItemId] ?? 0);
  const shortfall = order.lines.reduce((sum, l) => sum + shortOf(l) * l.unitPricePaise, 0);
  const shortLines = order.lines.filter((l) => shortOf(l) > 0).length;
  const who = [order.customerName, order.locality].filter(Boolean).join(' · ');

  return (
    <section
      className="overflow-hidden rounded-2xl border border-line bg-white"
      data-testid="packing-panel"
      aria-label={`Packing ${order.orderNumber}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-[18px] py-4">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-ink">Packing · {order.orderNumber}</h2>
          <p className="mt-0.5 text-xs text-ink-2">
            {who ? `${who} · ` : `${order.zone} · `}
            {order.packs.length
              ? `${order.packs.length} ${order.packs.length === 1 ? 'pack' : 'packs'}`
              : itemsText(order.lines.length)}
            {order.paymentMethod === 'cod' ? ' · cash on delivery' : ''}
          </p>
        </div>
        <Badge tone={order.status === 'processing' ? 'active' : 'neutral'}>
          {order.status === 'processing' ? 'Packing' : 'To pick'}
        </Badge>
      </header>

      {sections.map((section) => {
        const done = section.lines.filter((l) => shortOf(l) === 0).length;
        return (
          <div key={section.key} data-testid={`packing-pack-${section.key}`}>
            <div className="flex items-center gap-2.5 border-b border-line bg-surface px-[18px] py-2.5">
              <Icon name="package" size={16} strokeWidth={2.2} className="text-brand-deep" />
              <h3 className="text-[13.5px] font-semibold text-ink">{section.name}</h3>
              <span className="text-xs text-ink-3">{section.label}</span>
              <span className="ml-auto">
                {done === section.lines.length ? (
                  <Badge tone="success">Ready</Badge>
                ) : (
                  <span className="text-xs text-ink-2">
                    {done} of {section.lines.length} packed
                  </span>
                )}
              </span>
            </div>
            <ul>
              {section.lines.map((l) => {
                const value = packed[l.orderItemId] ?? 0;
                const full = value === l.quantity;
                const short = l.quantity - value;
                return (
                  <li
                    key={l.orderItemId}
                    className="flex items-center gap-3 border-b border-line px-[18px] py-2.5 last:border-b-0"
                  >
                    {manage ? (
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={full}
                        aria-label={`${l.productName} ${l.skuLabel} packed`}
                        onClick={() =>
                          setPacked((p) => ({ ...p, [l.orderItemId]: full ? 0 : l.quantity }))
                        }
                        className="flex size-8 shrink-0 items-center justify-center rounded-lg hover:bg-surface"
                      >
                        <CheckMark on={full} />
                      </button>
                    ) : null}
                    <ProductThumb imageKey={l.imageKey} name={l.productName} size={36} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-ink">{l.productName}</p>
                      <p className="text-[11.5px] text-ink-3">
                        {l.skuLabel}
                        {short > 0 && manage ? (
                          <span className="font-semibold text-brand-deep">
                            {' '}
                            · short {short} · {formatInr(short * l.unitPricePaise)} refund
                          </span>
                        ) : null}
                        {l.batches.length ? ` · ${l.batches.join(', ')}` : ''}
                        {l.awaitingReceipt ? (
                          <span className="text-brand-deep"> · awaiting goods receipt</span>
                        ) : null}
                      </p>
                    </div>
                    {manage && !full ? (
                      <label className="flex items-center gap-1.5 text-xs text-ink-2">
                        Packed
                        <input
                          className="h-8 w-14 rounded-lg border border-line-2 px-2 text-right text-[13px] text-ink focus:border-brand focus:ring-4 focus:ring-brand/15 focus:outline-none"
                          inputMode="numeric"
                          aria-label={`Packed ${l.productName} ${l.skuLabel}, ordered ${l.quantity}`}
                          value={String(value)}
                          onChange={(event) => {
                            const n = Number.parseInt(
                              event.target.value.replace(/\D/g, '') || '0',
                              10,
                            );
                            setPacked((p) => ({
                              ...p,
                              [l.orderItemId]: Math.min(l.quantity, Math.max(0, n)),
                            }));
                          }}
                        />
                        of
                      </label>
                    ) : null}
                    <span
                      className={cx(
                        'text-[13px] font-semibold tabular-nums',
                        !full && 'text-ink-2',
                      )}
                    >
                      × {l.quantity}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}

      {manage ? (
        <footer className="space-y-3 border-t border-line px-[18px] py-3.5">
          {shortLines ? (
            <Alert tone="warning">
              {itemsText(shortLines)} short: {formatInr(shortfall)} is removed from the order and,
              for a paid order, refunded automatically. No substitutions.
            </Alert>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            {order.status === 'confirmed' ? (
              <StartPickingButton orderId={order.id} version={order.version} />
            ) : null}
            <PackOrderButton
              orderId={order.id}
              orderNumber={order.orderNumber}
              version={order.version}
              lines={order.lines.map((l) => ({
                orderItemId: l.orderItemId,
                productName: l.productName,
                skuLabel: l.skuLabel,
                quantity: l.quantity,
                packedQuantity: packed[l.orderItemId] ?? 0,
              }))}
              packCount={Math.max(order.packs.length, 1)}
              shortfallPaise={shortfall}
              onDone={onPacked}
            />
          </div>
        </footer>
      ) : null}
    </section>
  );
}
