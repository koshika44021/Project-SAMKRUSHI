import {
  GOODS_RECEIPT_STATUS_LABELS,
  GOODS_RECEIPT_STATUSES,
  type GoodsReceiptStatus,
} from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { z } from 'zod';
import {
  Alert,
  Card,
  EmptyState,
  formatDateTimeIst,
  PageHeader,
  Pagination,
  Table,
  Tabs,
  Td,
  Th,
  Who,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { goodsReceiptListSchema } from '@/lib/server/inventory-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ReceiptStatusBadge } from '../_inventory/status';

export const metadata: Metadata = { title: 'Goods receiving' };

const querySchema = z.object({
  status: z.enum(GOODS_RECEIPT_STATUSES).optional().catch(undefined),
  page: z.coerce.number().int().min(1).catch(1),
});

const TABS: (GoodsReceiptStatus | undefined)[] = [undefined, ...GOODS_RECEIPT_STATUSES];

/** Receiving & quality (m2 design 15): status tabs with counts and the receipts table. */
export default async function ReceivingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireCapability('viewInventory');
  const raw = await searchParams;
  const query = querySchema.parse({ status: raw.status || undefined, page: raw.page ?? 1 });
  const supabase = await createSupabaseServerClient();
  // The list, plus one count per tab (page size 1).
  const [{ data, error }, ...counts] = await Promise.all([
    supabase.rpc('admin_list_goods_receipts', {
      ...(query.status ? { p_status: query.status } : {}),
      p_page: query.page,
      p_page_size: 25,
    }),
    ...TABS.map((status) =>
      supabase.rpc('admin_list_goods_receipts', {
        ...(status ? { p_status: status } : {}),
        p_page: 1,
        p_page_size: 1,
      }),
    ),
  ]);
  const parsed = goodsReceiptListSchema.safeParse(data);
  const countFor = (index: number) => {
    const result = goodsReceiptListSchema.safeParse(counts[index]?.data);
    return result.success ? result.data.pagination.totalItems : undefined;
  };
  const hrefFor = (status: GoodsReceiptStatus | undefined, page?: number) => {
    const params = new URLSearchParams({
      ...(status ? { status } : {}),
      ...(page && page > 1 ? { page: String(page) } : {}),
    }).toString();
    return params ? `/receiving?${params}` : '/receiving';
  };

  return (
    <>
      <PageHeader
        title="Receiving & quality"
        breadcrumb={[{ label: 'Operations' }, { label: 'Receiving & quality' }]}
        description="Receipts against purchase orders. Only the accepted quantity becomes sellable; draft receipts don't change stock, and posting creates batches from accepted quantities."
      />
      <Card flush>
        <Tabs
          inCard
          label="Receipt status"
          items={TABS.map((status, index) => ({
            href: hrefFor(status),
            label: status ? GOODS_RECEIPT_STATUS_LABELS[status] : 'All',
            count: countFor(index),
            active: query.status === status,
          }))}
        />
        {error || !parsed.success ? (
          <div className="p-4">
            <Alert tone="danger" title="Receipts could not be loaded.">
              Reload the page to try again.
            </Alert>
          </div>
        ) : parsed.data.items.length === 0 ? (
          <div className="p-4">
            <EmptyState title="No goods receipts">
              Receive goods from a sent purchase order in Procurement.
            </EmptyState>
          </div>
        ) : (
          <>
            <Table caption="Goods receipts" bare>
              <thead>
                <tr>
                  <Th>Receipt</Th>
                  <Th>Purchase order</Th>
                  <Th>Farmer / supplier</Th>
                  <Th className="text-right">Lines</Th>
                  <Th>Status</Th>
                  <Th>Received</Th>
                </tr>
              </thead>
              <tbody>
                {parsed.data.items.map((r) => (
                  <tr key={r.id}>
                    <Td>
                      <Link
                        href={`/receiving/${r.id}` as Route}
                        className="font-semibold hover:underline"
                      >
                        {r.receiptNumber}
                      </Link>
                    </Td>
                    <Td>
                      <Link
                        href={`/procurement/${r.poId}` as Route}
                        className="font-medium text-ink-2 hover:underline"
                      >
                        {r.poNumber}
                      </Link>
                    </Td>
                    <Td>
                      <Who name={r.supplierName} sub={r.supplierCode} />
                    </Td>
                    <Td className="text-right tabular-nums">{r.lineCount}</Td>
                    <Td>
                      <ReceiptStatusBadge status={r.status} />
                    </Td>
                    <Td className="text-ink-2">{formatDateTimeIst(r.receivedAt)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination
              inCard
              page={parsed.data.pagination.page}
              totalPages={parsed.data.pagination.totalPages}
              totalItems={parsed.data.pagination.totalItems}
              hrefFor={(page) => hrefFor(query.status, page)}
            />
          </>
        )}
      </Card>
    </>
  );
}
