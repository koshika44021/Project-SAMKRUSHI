'use client';

import { useState } from 'react';
import { Alert, Badge, Card } from '@/components/ui/primitives';
import { PackOrderButton, StartPickingButton } from '../_fulfilment/buttons';

export interface PickingOrder {
  id: string;
  orderNumber: string;
  status: 'confirmed' | 'processing';
  version: number;
  slot: string;
  zone: string;
  paymentMethod: string;
  lines: {
    orderItemId: string;
    productName: string;
    skuCode: string;
    skuLabel: string;
    quantity: number;
    batches: string[];
    awaitingReceipt: boolean;
  }[];
}

/** Picking queue cards (WEB_ADMIN §13): SKU, pack, quantity and the batch to pick from. */
export function PickingList({ orders, manage }: { orders: PickingOrder[]; manage: boolean }) {
  const [notice, setNotice] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      <div className="grid gap-4 lg:grid-cols-2" data-testid="picking-queue">
        {orders.map((o) => (
          <Card
            key={o.id}
            title={`${o.orderNumber} · ${o.slot.replace('-', '–')} · ${o.zone}`}
            actions={
              <div className="flex gap-2">
                <Badge tone={o.status === 'processing' ? 'info' : 'neutral'}>
                  {o.status === 'processing' ? 'Picking' : 'To pick'}
                </Badge>
                {o.paymentMethod === 'cod' ? <Badge>COD</Badge> : null}
              </div>
            }
          >
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500 uppercase">
                  <th className="py-1">Product</th>
                  <th className="py-1">Pack</th>
                  <th className="py-1 text-right">Qty</th>
                  <th className="py-1">Batch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {o.lines.map((l) => (
                  <tr key={l.orderItemId}>
                    <td className="py-1.5">
                      {l.productName}
                      <span className="block text-xs text-slate-500">{l.skuCode}</span>
                    </td>
                    <td className="py-1.5">{l.skuLabel}</td>
                    <td className="py-1.5 text-right font-medium">{l.quantity}</td>
                    <td className="py-1.5 text-xs">
                      {l.batches.length ? l.batches.join(', ') : null}
                      {l.awaitingReceipt ? (
                        <span className="block text-amber-700">Awaiting goods receipt</span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {manage ? (
              <div className="mt-3 flex justify-end gap-2">
                {o.status === 'confirmed' ? (
                  <StartPickingButton orderId={o.id} version={o.version} />
                ) : null}
                <PackOrderButton
                  orderId={o.id}
                  orderNumber={o.orderNumber}
                  version={o.version}
                  lines={o.lines}
                  onDone={setNotice}
                />
              </div>
            ) : null}
          </Card>
        ))}
      </div>
    </div>
  );
}
