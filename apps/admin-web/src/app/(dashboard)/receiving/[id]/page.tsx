import { formatBusinessDate } from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  Alert,
  Card,
  formatDateTimeIst,
  PageHeader,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { can, requireCapability } from '@/lib/auth/session';
import { goodsReceiptDetailSchema } from '@/lib/server/inventory-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ReceiptActions } from '../../_inventory/action-buttons';
import { ReceiptStatusBadge } from '../../_inventory/status';

export const metadata: Metadata = { title: 'Goods receipt' };

export default async function GoodsReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireCapability('viewInventory');
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_get_goods_receipt', { p_receipt_id: id });
  if (error?.code === 'PT404' || error?.code === '22P02') notFound();
  const parsed = goodsReceiptDetailSchema.safeParse(data);
  if (error || !parsed.success) {
    return <Alert tone="danger">The receipt could not be loaded. Reload the page.</Alert>;
  }
  const r = parsed.data;
  const manage = can(session, 'manageInventory');

  return (
    <>
      <PageHeader
        title={r.receiptNumber}
        breadcrumb={[
          { label: 'Operations' },
          { label: 'Receiving & quality', href: '/receiving' },
          { label: r.receiptNumber },
        ]}
        description={`${r.supplierName} (${r.supplierCode}) · received ${formatDateTimeIst(r.receivedAt)} by ${r.receivedByName ?? '—'}`}
        actions={
          manage && r.status === 'draft' ? <ReceiptActions id={r.id} version={r.version} /> : null
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-ink-2">
        <span data-testid="receipt-status">
          <ReceiptStatusBadge status={r.status} />
        </span>
        <span>
          Against{' '}
          <Link
            href={`/procurement/${r.poId}` as Route}
            className="font-semibold text-ink hover:underline"
          >
            {r.poNumber}
          </Link>{' '}
          · {r.lines.length} {r.lines.length === 1 ? 'line' : 'lines'}
        </span>
      </div>
      {r.status === 'draft' ? (
        <div className="mb-4">
          <Alert tone="warning" title="Draft — not yet stock">
            Post the receipt to create batches from the accepted quantities.
          </Alert>
        </div>
      ) : null}
      {r.status === 'cancelled' ? (
        <div className="mb-4">
          <Alert tone="neutral" title="Cancelled">
            {formatDateTimeIst(r.cancelledAt)} — {r.cancelReason}
          </Alert>
        </div>
      ) : null}
      {r.overReceiptReason ? (
        <div className="mb-4">
          <Alert tone="info" title="Over-receipt accepted">
            {r.overReceiptReason}
          </Alert>
        </div>
      ) : null}

      <Card
        title="Lines"
        description="Accepted + rejected + damaged = received. Posting creates a batch per accepted line."
        flush
      >
        <Table caption="Receipt lines" bare>
          <thead>
            <tr>
              <Th>Product</Th>
              <Th>Received</Th>
              <Th>Accepted</Th>
              <Th>Rejected</Th>
              <Th>Damaged</Th>
              <Th>Quality</Th>
              <Th>Lot / harvest</Th>
              <Th>Evidence</Th>
              <Th>Batch</Th>
            </tr>
          </thead>
          <tbody>
            {r.lines.map((line) => (
              <tr key={line.id}>
                <Td className="font-semibold">{line.productName}</Td>
                <Td>
                  {line.receivedQuantity} {line.unit}
                </Td>
                <Td>
                  {line.acceptedQuantity} {line.unit}
                </Td>
                <Td>
                  {line.rejectedQuantity} {line.unit}
                </Td>
                <Td>
                  {line.damagedQuantity} {line.unit}
                </Td>
                <Td>
                  {line.qualityGrade ?? '—'}
                  {line.qualityNotes ? (
                    <span className="block text-xs text-ink-3">{line.qualityNotes}</span>
                  ) : null}
                </Td>
                <Td className="text-xs">
                  {line.lotCode ?? '—'}
                  {line.harvestDate ? (
                    <span className="block text-ink-3">
                      harvest {formatBusinessDate(line.harvestDate)}
                    </span>
                  ) : null}
                </Td>
                <Td className="text-xs">
                  {line.hasEvidence ? (
                    manage ? (
                      <a
                        href={`/receiving/evidence/${line.id}`}
                        target="_blank"
                        rel="noopener"
                        className="font-semibold text-brand-deep hover:underline"
                      >
                        View evidence
                      </a>
                    ) : (
                      'Evidence attached'
                    )
                  ) : (
                    '—'
                  )}
                </Td>
                <Td>
                  {line.batchId ? (
                    <Link
                      href={`/inventory/batches/${line.batchId}` as Route}
                      className="font-semibold hover:underline"
                    >
                      {line.batchCode}
                    </Link>
                  ) : (
                    <span className="text-xs text-ink-3">
                      {r.status === 'posted' ? 'No accepted stock' : '—'}
                    </span>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      {r.notes ? (
        <Card title="Notes" className="mt-[18px]">
          <p className="text-sm whitespace-pre-wrap">{r.notes}</p>
        </Card>
      ) : null}
    </>
  );
}
