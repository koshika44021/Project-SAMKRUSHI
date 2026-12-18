import { formatBusinessDate, formatInr } from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { BusinessDatePicker } from '@/components/business-date-picker';
import {
  Alert,
  Badge,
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
import { can, requireStaff } from '@/lib/auth/session';
import { resolveBusinessDate } from '@/lib/server/business-date';
import { productAvailabilitySchema, supplyListSchema } from '@/lib/server/rpc-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { SupplyRowActions } from './supply-row-actions';

export const metadata: Metadata = { title: 'Products & Availability' };

const STATUS_TONE = { available: 'success', limited: 'warning', unavailable: 'neutral' } as const;

/** Availability | Nutrition (design 13). */
function ViewSwitch() {
  return (
    <Segmented
      label="Products & availability views"
      items={[
        { href: '/availability', label: 'Availability', active: true },
        { href: '/availability/nutrition', label: 'Nutrition' },
      ]}
    />
  );
}

export default async function AvailabilityPage({
  searchParams,
}: {
  searchParams: Promise<{
    date?: string;
    product?: string;
    status?: string;
    page?: string;
    saved?: string;
  }>;
}) {
  const session = await requireStaff();
  const raw = await searchParams;
  const { selected, today } = resolveBusinessDate(raw.date);
  const supabase = await createSupabaseServerClient();
  const viewSupply = can(session, 'viewSupply');
  const manageSupply = can(session, 'manageSupply');

  if (!viewSupply && !can(session, 'viewCatalog')) {
    return <EmptyState title="Products & Availability is not available for your role" />;
  }

  // Catalog-only roles (finance, support) see the seeded catalog without supply data.
  if (!viewSupply) {
    const { data: products } = await supabase
      .from('products')
      .select(
        'id, product_code, name, base_unit, is_active, is_listable, product_skus(id, sku_code, label, pack_quantity, sale_unit, price_paise, is_active)',
      )
      .eq('kind', 'produce')
      .order('display_order');
    return (
      <>
        <PageHeader
          title="Products"
          breadcrumb={[{ label: 'Catalog & supply' }, { label: 'Products & availability' }]}
          description="Predefined catalog. Farmer supply is not visible for your role."
          actions={<ViewSwitch />}
        />
        <Card flush>
          <Table caption="Catalog" bare>
            <thead>
              <tr>
                <Th>Product</Th>
                <Th>Base unit</Th>
                <Th>Packs</Th>
              </tr>
            </thead>
            <tbody>
              {(products ?? []).map((p) => (
                <tr key={p.id}>
                  <Td>
                    <span className="block font-semibold">{p.name}</span>
                    <span className="block text-[11.5px] text-ink-3">{p.product_code}</span>
                  </Td>
                  <Td>{p.base_unit}</Td>
                  <Td>
                    {p.product_skus
                      .map((k) => `${k.label} · ${formatInr(k.price_paise)}`)
                      .join('; ')}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </>
    );
  }

  const page = Math.max(1, Number(raw.page) || 1);
  const [{ data: availability, error: availabilityError }, { data: supply }, { data: products }] =
    await Promise.all([
      supabase.rpc('admin_product_availability', { p_business_date: selected }),
      supabase.rpc('admin_list_supply', {
        p_business_date: selected,
        ...(raw.product ? { p_product_id: raw.product } : {}),
        ...(raw.status === 'active' || raw.status === 'inactive' ? { p_status: raw.status } : {}),
        p_page: page,
        p_page_size: 25,
      }),
      supabase
        .from('products')
        .select('id, name')
        .eq('kind', 'produce')
        .eq('is_active', true)
        .order('display_order'),
    ]);
  const avail = productAvailabilitySchema.safeParse(availability);
  const supplyList = supplyListSchema.safeParse(supply);

  return (
    <>
      <PageHeader
        title="Products & availability"
        breadcrumb={[{ label: 'Catalog & supply' }, { label: 'Products & availability' }]}
        description="Farmer-confirmed supply and the resulting sellable quantity per product. Not warehouse stock."
        actions={
          <>
            <ViewSwitch />
            {manageSupply ? (
              <Link
                href={`/availability/supply/new?date=${selected}` as Route}
                className={buttonClass('primary')}
              >
                Add farmer-confirmed supply
              </Link>
            ) : null}
          </>
        }
      />
      <BusinessDatePicker selected={selected} today={today} />
      {raw.saved ? (
        <div className="mb-4">
          <Alert tone="success">Supply recorded.</Alert>
        </div>
      ) : null}

      <Card
        title={`Available to list — ${formatBusinessDate(selected)}`}
        description="Each product keeps its own unit."
        className="mb-[18px]"
        flush
      >
        {availabilityError || !avail.success ? (
          <div className="p-4">
            <Alert tone="danger">Availability could not be loaded.</Alert>
          </div>
        ) : (
          <Table caption="Availability by product" bare>
            <thead>
              <tr>
                <Th>Product</Th>
                <Th>Farmer-confirmed supply</Th>
                <Th>Sellable quantity</Th>
                <Th>Farmers</Th>
                <Th>Packs (max orderable)</Th>
              </tr>
            </thead>
            <tbody>
              {avail.data.map((p) => (
                <tr key={p.productId} data-testid={`availability-${p.productCode}`}>
                  <Td>
                    <span className="block font-semibold">{p.name}</span>
                    <span className="block text-[11.5px] text-ink-3">
                      {p.categoryName}
                      {p.isListable ? '' : ' · not listable'}
                    </span>
                  </Td>
                  <Td>
                    {p.farmerConfirmedSupply} {p.baseUnit}
                  </Td>
                  <Td>
                    <span data-testid={`sellable-${p.productCode}`}>
                      {p.sellableQuantity} {p.baseUnit}
                    </span>
                    {p.lowSupplyThreshold ? (
                      <span className="block text-xs text-ink-3">
                        low at ≤ {p.lowSupplyThreshold} {p.baseUnit}
                      </span>
                    ) : null}
                  </Td>
                  <Td>{p.contributingFarmers}</Td>
                  <Td>
                    <ul className="space-y-0.5">
                      {p.skus.map((k) => (
                        <li key={k.skuId} className="flex items-center gap-2 text-xs">
                          <span className="font-mono">{k.skuCode}</span>
                          <Badge tone={STATUS_TONE[k.availabilityStatus]}>
                            {k.availabilityStatus} · {k.maxOrderable}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <p className="border-t border-line px-4 py-3 text-xs text-ink-3">
          Sellable quantity = active, unexpired farmer-confirmed supply from active farmers for this
          date (MVP rule).
        </p>
      </Card>

      <Card title="Farmer-confirmed supply records" flush>
        <form method="get">
          <Toolbar>
            <input type="hidden" name="date" value={selected} />
            <select
              name="product"
              defaultValue={raw.product ?? ''}
              aria-label="Product"
              className={toolbarInputClass}
            >
              <option value="">Product: All</option>
              {(products ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              name="status"
              defaultValue={raw.status ?? ''}
              aria-label="Status"
              className={toolbarInputClass}
            >
              <option value="">Status: Any</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            <button type="submit" className={buttonClass('secondary')}>
              Apply
            </button>
          </Toolbar>
        </form>
        {!supplyList.success || supplyList.data.items.length === 0 ? (
          <div className="p-4">
            <EmptyState title="No supply records for this date" />
          </div>
        ) : (
          <>
            <Table caption="Supply records" bare>
              <thead>
                <tr>
                  <Th>Farmer</Th>
                  <Th>Product</Th>
                  <Th>Quantity</Th>
                  <Th>Confirmation</Th>
                  <Th>Status</Th>
                  <Th>Last change</Th>
                  {manageSupply ? <Th>Actions</Th> : null}
                </tr>
              </thead>
              <tbody>
                {supplyList.data.items.map((s) => (
                  <tr key={s.id}>
                    <Td>
                      <Link
                        className="block font-semibold hover:underline"
                        href={`/farmers/${s.supplierId}` as Route}
                      >
                        {s.supplierName}
                      </Link>
                      <span className="block text-[11.5px] text-ink-3">{s.supplierCode}</span>
                    </Td>
                    <Td>{s.productName}</Td>
                    <Td data-testid={`supply-qty-${s.id}`}>
                      {s.quantity} {s.unit}
                    </Td>
                    <Td>
                      {s.confirmationSource} · {s.confirmedByName ?? '—'}
                      <span className="block text-xs text-ink-3">
                        {formatDateTimeIst(s.confirmedAt)}
                      </span>
                      {s.hasEvidence ? (
                        manageSupply ? (
                          <a
                            className="text-xs font-semibold text-brand-deep hover:underline"
                            href={`/availability/evidence/${s.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid={`evidence-${s.id}`}
                          >
                            View evidence
                          </a>
                        ) : (
                          <span className="block text-xs text-ink-3">Evidence attached</span>
                        )
                      ) : null}
                    </Td>
                    <Td>
                      {s.status === 'inactive' ? (
                        <Badge>Inactive</Badge>
                      ) : s.supplierStatus !== 'active' ? (
                        <Badge tone="warning">Farmer not active</Badge>
                      ) : s.isExpired ? (
                        <Badge tone="warning">Expired</Badge>
                      ) : (
                        <Badge tone="success">Active</Badge>
                      )}
                    </Td>
                    <Td>
                      {s.changeReason ?? '—'}
                      <span className="block text-xs text-ink-3">
                        {formatDateTimeIst(s.updatedAt)}
                      </span>
                    </Td>
                    {manageSupply ? (
                      <Td>
                        <SupplyRowActions
                          id={s.id}
                          version={s.version}
                          status={s.status}
                          quantity={s.quantity}
                          unit={s.unit}
                          expired={s.isExpired}
                        />
                      </Td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination
              inCard
              page={supplyList.data.pagination.page}
              totalPages={supplyList.data.pagination.totalPages}
              totalItems={supplyList.data.pagination.totalItems}
              hrefFor={(p) =>
                `/availability?date=${selected}&page=${p}${raw.product ? `&product=${raw.product}` : ''}${raw.status ? `&status=${raw.status}` : ''}`
              }
            />
          </>
        )}
      </Card>
    </>
  );
}
