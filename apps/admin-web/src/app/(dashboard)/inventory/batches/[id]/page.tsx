import { formatBusinessDate, MOVEMENT_TYPE_LABELS } from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  Alert,
  Card,
  formatDateTimeIst,
  Kpi,
  PageHeader,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { can, requireCapability } from '@/lib/auth/session';
import { batchDetailSchema } from '@/lib/server/inventory-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { BatchActions } from '../../../_inventory/action-buttons';
import { BatchStatusBadge, formatUnitCost } from '../../../_inventory/status';

export const metadata: Metadata = { title: 'Batch' };

export default async function BatchPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireCapability('viewInventory');
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_get_batch', { p_batch_id: id });
  if (error?.code === 'PT404' || error?.code === '22P02') notFound();
  const parsed = batchDetailSchema.safeParse(data);
  if (error || !parsed.success) {
    return <Alert tone="danger">The batch could not be loaded. Reload the page.</Alert>;
  }
  const b = parsed.data;

  return (
    <>
      <PageHeader
        title={b.batchCode}
        breadcrumb={[
          { label: 'Operations' },
          { label: 'Inventory & batches', href: '/inventory' },
          { label: b.batchCode },
        ]}
        description={`${b.productName} · ${b.supplierName} (${b.supplierCode})`}
        actions={
          can(session, 'manageInventory') ? (
            <BatchActions batchId={b.id} version={b.version} status={b.status} unit={b.unit} />
          ) : null
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-ink-2">
        <span data-testid="batch-status">
          <BatchStatusBadge status={b.status} />
        </span>
        <span>
          From receipt{' '}
          <Link
            href={`/receiving/${b.receiptId}` as Route}
            className="font-semibold text-ink hover:underline"
          >
            {b.receiptNumber}
          </Link>{' '}
          · received {formatDateTimeIst(b.receivedAt)}
        </span>
      </div>
      {b.statusReason && b.status !== 'active' ? (
        <div className="mb-4">
          <Alert tone={b.status === 'recalled' ? 'danger' : 'warning'}>{b.statusReason}</Alert>
        </div>
      ) : null}

      <div className="mb-[18px] grid gap-[18px] sm:grid-cols-2 xl:grid-cols-5">
        <Kpi
          label="Initial (accepted)"
          icon="clipboardCheck"
          value={`${b.initialQuantity} ${b.unit}`}
        />
        <Kpi label="On hand" icon="layers" value={`${b.onHand} ${b.unit}`} testId="batch-on-hand" />
        <Kpi label="Reserved" icon="cart" value={`${b.reserved} ${b.unit}`} />
        <Kpi
          label="Available"
          icon="leaf"
          value={`${b.available} ${b.unit}`}
          testId="batch-available"
        />
        <Kpi label="Agreed cost" icon="wallet" value={formatUnitCost(b.unitCostPaise, b.unit)} />
      </div>
      <p className="mb-4 text-xs text-ink-3">
        {b.harvestDate ? `Harvest ${formatBusinessDate(b.harvestDate)} (not an expiry date). ` : ''}
        No sell-by policy applies; allocation is first received, first out.
      </p>

      <Card title="Movement ledger" description="Append-only: every change is a new row." flush>
        <Table caption="Stock movements" bare>
          <thead>
            <tr>
              <Th>When</Th>
              <Th>Movement</Th>
              <Th>Quantity</Th>
              <Th>Reason</Th>
              <Th>By</Th>
            </tr>
          </thead>
          <tbody data-testid="movement-ledger">
            {b.movements.map((m) => (
              <tr key={m.id}>
                <Td className="text-xs text-ink-3">{formatDateTimeIst(m.createdAt)}</Td>
                <Td>{MOVEMENT_TYPE_LABELS[m.movementType]}</Td>
                <Td
                  className={
                    m.quantityDelta.startsWith('-') ? 'text-brand-deep' : 'text-brand-deep'
                  }
                >
                  {m.quantityDelta.startsWith('-') ? m.quantityDelta : `+${m.quantityDelta}`}{' '}
                  {b.unit}
                </Td>
                <Td>{m.reason ?? '—'}</Td>
                <Td>{m.createdByName ?? '—'}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      {b.recalls.length ? (
        <Card title="Recalls" className="mt-[18px]">
          <ul className="divide-y divide-line text-sm">
            {b.recalls.map((r) => (
              <li key={r.recallNumber} className="py-2">
                <strong>{r.recallNumber}</strong> · {formatDateTimeIst(r.createdAt)} — {r.reason}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
