import {
  formatBusinessDate,
  PURCHASE_ORDER_STATUS_LABELS,
  PURCHASE_ORDER_STATUSES,
  type PurchaseOrderStatus,
  purchaseOrderListQuerySchema,
} from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { BusinessDatePicker } from '@/components/business-date-picker';
import { Icon } from '@/components/ui/icons';
import {
  Alert,
  buttonClass,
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
import { can, requireCapability } from '@/lib/auth/session';
import { resolveBusinessDate } from '@/lib/server/business-date';
import { purchaseOrderListSchema, supplyAwaitingPoSchema } from '@/lib/server/inventory-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { PurchaseOrderFromSupplyButton } from '../_inventory/forms';
import { PoStatusBadge } from '../_inventory/status';

export const metadata: Metadata = { title: 'Procurement' };

type Search = Record<string, string | undefined>;

const TABS: (PurchaseOrderStatus | undefined)[] = [undefined, ...PURCHASE_ORDER_STATUSES];

/** Purchase orders (m1 design 08): supply waiting for a PO, then the status tabs and the list. */
export default async function ProcurementPage({ searchParams }: { searchParams: Promise<Search> }) {
  const session = await requireCapability('viewInventory');
  const raw = await searchParams;
  const query = purchaseOrderListQuerySchema.parse({
    ...raw,
    status: raw.status || undefined,
    supplierId: raw.supplierId || undefined,
  });
  const { selected, today } = resolveBusinessDate(raw.date);
  const manage = can(session, 'manageInventory');

  const supabase = await createSupabaseServerClient();
  const supplier = query.supplierId ? { p_supplier_id: query.supplierId } : {};
  // The list, the supply waiting for a PO, and one count per tab (page size 1).
  const [list, awaiting, ...counts] = await Promise.all([
    supabase.rpc('admin_list_purchase_orders', {
      ...(query.status ? { p_status: query.status } : {}),
      ...supplier,
      p_page: query.page,
      p_page_size: query.pageSize,
    }),
    supabase.rpc('admin_supply_awaiting_po', { p_business_date: selected }),
    ...TABS.map((status) =>
      supabase.rpc('admin_list_purchase_orders', {
        ...(status ? { p_status: status } : {}),
        ...supplier,
        p_page: 1,
        p_page_size: 1,
      }),
    ),
  ]);
  const parsed = purchaseOrderListSchema.safeParse(list.data);
  const awaitingParsed = supplyAwaitingPoSchema.safeParse(awaiting.data);
  const countFor = (index: number) => {
    const result = purchaseOrderListSchema.safeParse(counts[index]?.data);
    return result.success ? result.data.pagination.totalItems : undefined;
  };

  const hrefWith = (changes: Search) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...raw, ...changes }))
      if (value) params.set(key, value);
    const qs = params.toString();
    return qs ? `/procurement?${qs}` : '/procurement';
  };

  return (
    <>
      <PageHeader
        title="Purchase orders"
        breadcrumb={[{ label: 'Operations' }, { label: 'Procurement' }]}
        description="Raising a PO never changes stock. Stock is created only when goods are received and accepted."
        actions={
          manage ? (
            <Link href="/procurement/new" className={buttonClass('primary')}>
              <Icon name="plus" size={16} />
              New purchase order
            </Link>
          ) : null
        }
      />

      <Card
        title="Farmer-confirmed supply awaiting a purchase order"
        description="Active supply that no purchase order covers yet."
        className="mb-[18px]"
      >
        <BusinessDatePicker
          selected={selected}
          today={today}
          extraParams={{ status: raw.status, supplierId: raw.supplierId }}
        />
        {!awaitingParsed.success ? (
          <Alert tone="danger">Supply awaiting a purchase order could not be loaded.</Alert>
        ) : awaitingParsed.data.length === 0 ? (
          <p className="text-[13px] text-ink-2">
            No active farmer-confirmed supply for {formatBusinessDate(selected)} is waiting for a
            purchase order.
          </p>
        ) : (
          <ul className="-my-2 divide-y divide-line" data-testid="supply-awaiting-po">
            {awaitingParsed.data.map((row) => (
              <li key={row.supplierId} className="flex items-center justify-between gap-3 py-2.5">
                <Who
                  name={row.supplierName}
                  sub={`${row.supplierCode} · ${row.records} supply record${row.records === 1 ? '' : 's'}`}
                />
                {manage ? (
                  <PurchaseOrderFromSupplyButton
                    supplierId={row.supplierId}
                    businessDate={selected}
                    label="Create PO from supply"
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card flush>
        <Tabs
          inCard
          label="Purchase order status"
          items={TABS.map((status, index) => ({
            href: hrefWith({ status, page: undefined }),
            label: status ? PURCHASE_ORDER_STATUS_LABELS[status] : 'All',
            count: countFor(index),
            active: query.status === status,
          }))}
        />
        {list.error || !parsed.success ? (
          <div className="p-4">
            <Alert tone="danger" title="Purchase orders could not be loaded.">
              Reload the page to try again.
            </Alert>
          </div>
        ) : parsed.data.items.length === 0 ? (
          <div className="p-4">
            <EmptyState title="No purchase orders">
              {query.status
                ? 'Try another status.'
                : 'Create one from farmer-confirmed supply above, or start a new purchase order.'}
            </EmptyState>
          </div>
        ) : (
          <>
            <Table caption="Purchase orders" bare>
              <thead>
                <tr>
                  <Th>PO number</Th>
                  <Th>Farmer / supplier</Th>
                  <Th>Expected</Th>
                  <Th>Lines</Th>
                  <Th>Status</Th>
                  <Th>Created</Th>
                </tr>
              </thead>
              <tbody>
                {parsed.data.items.map((po) => (
                  <tr key={po.id}>
                    <Td>
                      <Link
                        href={`/procurement/${po.id}` as Route}
                        className="font-semibold hover:underline"
                      >
                        {po.poNumber}
                      </Link>
                    </Td>
                    <Td>
                      <Who name={po.supplierName} sub={po.supplierCode} />
                    </Td>
                    <Td>{formatBusinessDate(po.expectedDate)}</Td>
                    <Td>
                      {po.lineCount} {po.lineCount === 1 ? 'item' : 'items'}
                    </Td>
                    <Td>
                      <PoStatusBadge status={po.status} />
                    </Td>
                    <Td className="text-ink-2">{formatDateTimeIst(po.createdAt)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination
              inCard
              page={parsed.data.pagination.page}
              totalPages={parsed.data.pagination.totalPages}
              totalItems={parsed.data.pagination.totalItems}
              hrefFor={(page) => hrefWith({ page: String(page) })}
            />
          </>
        )}
      </Card>
    </>
  );
}
