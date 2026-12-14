import { BATCH_STATUS_LABELS, BATCH_STATUSES, batchListQuerySchema } from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import {
  Alert,
  buttonClass,
  Card,
  EmptyState,
  formatDateTimeIst,
  PageHeader,
  Pagination,
  Segmented,
  Table,
  Td,
  Th,
  Toolbar,
  toolbarInputClass,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { batchListSchema, inventorySummarySchema } from '@/lib/server/inventory-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { BatchStatusBadge } from '../_inventory/status';

export const metadata: Metadata = { title: 'Inventory & batches' };

type Search = Record<string, string | undefined>;

/** Inventory & batches (m1 design 10): one card that shows the batches or the stock by product. */
export default async function InventoryPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireCapability('viewInventory');
  const raw = await searchParams;
  const byProduct = raw.view === 'product';
  const query = batchListQuerySchema.safeParse({
    ...raw,
    status: raw.status || undefined,
    productId: raw.productId || undefined,
  });
  const q = query.success ? query.data : batchListQuerySchema.parse({});

  const supabase = await createSupabaseServerClient();
  const [summary, batches] = await Promise.all([
    supabase.rpc('admin_inventory_summary'),
    byProduct
      ? null
      : supabase.rpc('admin_list_batches', {
          ...(q.productId ? { p_product_id: q.productId } : {}),
          ...(q.status ? { p_status: q.status } : {}),
          p_page: q.page,
          p_page_size: q.pageSize,
        }),
  ]);
  const summaryParsed = inventorySummarySchema.safeParse(summary.data);
  const batchesParsed = batches ? batchListSchema.safeParse(batches.data) : null;
  const products = summaryParsed.success ? summaryParsed.data : [];
  const stocked = products.filter(
    (p) => p.batchCount > 0 || p.recalled !== '0' || p.rejectedTotal !== '0',
  );

  const hrefWith = (changes: Search) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...raw, ...changes }))
      if (value) params.set(key, value);
    const qs = params.toString();
    return qs ? `/inventory?${qs}` : '/inventory';
  };

  return (
    <>
      <PageHeader
        title="Inventory & batches"
        breadcrumb={[{ label: 'Operations' }, { label: 'Inventory & batches' }]}
        description="Accepted stock by batch, from posted receipts. On hand is the sum of the movement ledger; held and recalled batches can't be reserved."
      />

      <Card flush>
        <form method="get">
          <Toolbar>
            <Segmented
              label="View"
              items={[
                {
                  href: hrefWith({ view: undefined }),
                  label: 'By batch',
                  active: !byProduct,
                },
                { href: '/inventory?view=product', label: 'By product', active: byProduct },
              ]}
            />
            {byProduct ? null : (
              <>
                <select
                  name="productId"
                  defaultValue={q.productId ?? ''}
                  aria-label="Product"
                  className={toolbarInputClass}
                >
                  <option value="">Product: All</option>
                  {stocked.map((p) => (
                    <option key={p.productId} value={p.productId}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  name="status"
                  defaultValue={q.status ?? ''}
                  aria-label="Batch status"
                  className={toolbarInputClass}
                >
                  <option value="">Status: Any</option>
                  {BATCH_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {BATCH_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
                <button type="submit" className={buttonClass('secondary')}>
                  Apply
                </button>
              </>
            )}
          </Toolbar>
        </form>

        {byProduct ? (
          !summaryParsed.success ? (
            <div className="p-4">
              <Alert tone="danger">The inventory summary could not be loaded.</Alert>
            </div>
          ) : stocked.length === 0 ? (
            <div className="p-4">
              <EmptyState title="No stock yet">
                Post a goods receipt to create the first batch.
              </EmptyState>
            </div>
          ) : (
            <>
              <Table caption="Stock by product (base unit)" bare>
                <thead>
                  <tr>
                    <Th>Product</Th>
                    <Th className="text-right">On hand (active)</Th>
                    <Th className="text-right">Reserved on batches</Th>
                    <Th className="text-right">On hold</Th>
                    <Th className="text-right">Recalled</Th>
                    <Th className="text-right">Rejected / damaged</Th>
                    <Th className="text-right">Available today</Th>
                  </tr>
                </thead>
                <tbody data-testid="inventory-summary">
                  {stocked.map((p) => (
                    <tr key={p.productId} data-product={p.productCode}>
                      <Td>
                        <Link
                          href={`/inventory?productId=${p.productId}` as Route}
                          className="block font-semibold hover:underline"
                        >
                          {p.name}
                        </Link>
                        <small className="block text-[11.5px] text-ink-3">{p.productCode}</small>
                      </Td>
                      <Td className="text-right tabular-nums">
                        {p.onHandActive} {p.baseUnit}
                      </Td>
                      <Td className="text-right tabular-nums">
                        {p.reservedOnBatches} {p.baseUnit}
                      </Td>
                      <Td className="text-right tabular-nums">
                        {p.onHold} {p.baseUnit}
                      </Td>
                      <Td className="text-right tabular-nums">
                        {p.recalled} {p.baseUnit}
                      </Td>
                      <Td className="text-right tabular-nums">
                        {p.rejectedTotal} / {p.damagedTotal} {p.baseUnit}
                      </Td>
                      <Td
                        className="text-right font-semibold tabular-nums"
                        data-testid={`atp-${p.productCode}`}
                      >
                        {p.atpToday} {p.baseUnit}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <p className="border-t border-line px-4 py-3 text-xs text-ink-3">
                Available today = active on hand + open farmer-confirmed supply for today −
                reservations. Rejected and damaged count every receipt.
              </p>
            </>
          )
        ) : !batchesParsed || batches?.error || !batchesParsed.success ? (
          <div className="p-4">
            <Alert tone="danger">Batches could not be loaded.</Alert>
          </div>
        ) : batchesParsed.data.items.length === 0 ? (
          <div className="p-4">
            <EmptyState title="No batches match">
              {q.productId || q.status
                ? 'Try other filters.'
                : 'Post a goods receipt to create the first batch.'}
            </EmptyState>
          </div>
        ) : (
          <>
            <Table caption="Batches (oldest received first — FIFO)" bare>
              <thead>
                <tr>
                  <Th>Batch</Th>
                  <Th>Product</Th>
                  <Th>Farmer / supplier</Th>
                  <Th>Received</Th>
                  <Th className="text-right">On hand</Th>
                  <Th className="text-right">Reserved</Th>
                  <Th className="text-right">Available</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {batchesParsed.data.items.map((b) => (
                  <tr key={b.id}>
                    <Td>
                      <Link
                        href={`/inventory/batches/${b.id}` as Route}
                        className="font-semibold hover:underline"
                      >
                        {b.batchCode}
                      </Link>
                    </Td>
                    <Td className="font-medium">{b.productName}</Td>
                    <Td>
                      <span className="block">{b.supplierName}</span>
                      <small className="block text-[11.5px] text-ink-3">{b.supplierCode}</small>
                    </Td>
                    <Td className="text-ink-2">{formatDateTimeIst(b.receivedAt)}</Td>
                    <Td className="text-right tabular-nums">
                      {b.onHand} {b.unit}
                    </Td>
                    <Td className="text-right tabular-nums">
                      {b.reserved} {b.unit}
                    </Td>
                    <Td className="text-right font-semibold tabular-nums">
                      {b.available} {b.unit}
                    </Td>
                    <Td>
                      <BatchStatusBadge status={b.status} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination
              inCard
              page={batchesParsed.data.pagination.page}
              totalPages={batchesParsed.data.pagination.totalPages}
              totalItems={batchesParsed.data.pagination.totalItems}
              hrefFor={(page) => hrefWith({ page: String(page) })}
            />
          </>
        )}
      </Card>
    </>
  );
}
