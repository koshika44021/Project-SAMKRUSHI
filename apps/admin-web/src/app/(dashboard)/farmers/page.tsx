import {
  farmerListQuerySchema,
  SUPPLIER_STATUS_LABELS,
  SUPPLIER_STATUSES,
  type SupplierStatus,
} from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { Icon } from '@/components/ui/icons';
import {
  Alert,
  Avatar,
  Badge,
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
  Toolbar,
  toolbarInputClass,
} from '@/components/ui/primitives';
import { can, requireCapability } from '@/lib/auth/session';
import { farmerListSchema } from '@/lib/server/rpc-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { statusTone } from './status';

export const metadata: Metadata = { title: 'Farmers' };

type Search = Record<string, string | undefined>;

export default async function FarmersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const session = await requireCapability('viewFarmers');
  const raw = await searchParams;
  const query = farmerListQuerySchema.parse({
    ...raw,
    status: raw.status || undefined,
    search: raw.search || undefined,
    district: raw.district || undefined,
    locality: raw.locality || undefined,
  });

  const supabase = await createSupabaseServerClient();
  const filters = {
    p_search: query.search,
    p_district: query.district,
    p_locality: query.locality,
    p_sort: query.sort,
  };
  // The list, plus one count per status tab (page size 1, same filters), in the design's order.
  const statusTabs: (SupplierStatus | undefined)[] = [
    undefined,
    'active',
    'pending_verification',
    'suspended',
    'inactive',
  ];
  const [list, ...counts] = await Promise.all([
    supabase.rpc('admin_list_farmers', {
      ...filters,
      p_status: query.status,
      p_page: query.page,
      p_page_size: query.pageSize,
    }),
    ...statusTabs.map((status) =>
      supabase.rpc('admin_list_farmers', {
        ...filters,
        p_status: status,
        p_page: 1,
        p_page_size: 1,
      }),
    ),
  ]);
  const parsed = farmerListSchema.safeParse(list.data);
  const countFor = (index: number): number | undefined => {
    const result = farmerListSchema.safeParse(counts[index]?.data);
    return result.success ? result.data.pagination.totalItems : undefined;
  };
  const total = countFor(0);
  const active = countFor(SUPPLIER_STATUSES.indexOf('active') + 1);
  const pending = countFor(SUPPLIER_STATUSES.indexOf('pending_verification') + 1);

  const hrefWith = (changes: Search) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...raw, ...changes }))
      if (value) params.set(key, value);
    const qs = params.toString();
    return qs ? `/farmers?${qs}` : '/farmers';
  };

  return (
    <>
      <PageHeader
        title="Farmers"
        breadcrumb={[{ label: 'Catalog & supply' }, { label: 'Farmers' }]}
        description={
          total === undefined
            ? 'Registered farmers. Deactivated farmers keep their history.'
            : `${active ?? 0} active · ${pending ?? 0} pending verification · ${total} total`
        }
        actions={
          can(session, 'manageFarmers') ? (
            <Link href="/farmers/new" className={buttonClass('primary')}>
              <Icon name="plus" size={16} />
              Register farmer
            </Link>
          ) : null
        }
      />

      <Card flush>
        <Tabs
          inCard
          label="Farmer status"
          items={statusTabs.map((status, index) => ({
            href: hrefWith({ status, page: undefined }),
            label: status ? SUPPLIER_STATUS_LABELS[status] : 'All',
            count: countFor(index),
            active: query.status === status,
          }))}
        />
        <form method="get">
          <Toolbar>
            {query.status ? <input type="hidden" name="status" value={query.status} /> : null}
            <label className="relative">
              <span className="sr-only">Search farmers</span>
              <Icon
                name="search"
                size={16}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3"
              />
              <input
                name="search"
                defaultValue={query.search}
                placeholder={
                  can(session, 'viewFarmerPhotos')
                    ? 'Search by name, code or phone'
                    : 'Search by name or code'
                }
                aria-label="Search farmers"
                className={`${toolbarInputClass} w-[300px] max-w-full pl-9`}
              />
            </label>
            <input
              name="district"
              defaultValue={query.district}
              placeholder="District"
              aria-label="District"
              className={`${toolbarInputClass} w-40`}
            />
            <input
              name="locality"
              defaultValue={query.locality}
              placeholder="Village / mandal"
              aria-label="Locality"
              className={`${toolbarInputClass} w-44`}
            />
            <span className="flex-1" />
            <select
              name="sort"
              defaultValue={query.sort}
              aria-label="Sort"
              className={toolbarInputClass}
            >
              <option value="name">Sort: Name</option>
              <option value="code">Sort: Code</option>
              <option value="recent">Sort: Recently updated</option>
              <option value="last_supply">Sort: Last supply update</option>
            </select>
            <button type="submit" className={buttonClass('secondary')}>
              Apply
            </button>
          </Toolbar>
        </form>

        {list.error || !parsed.success ? (
          <div className="p-4">
            <Alert tone="danger" title="Farmers could not be loaded.">
              Reload the page to try again.
            </Alert>
          </div>
        ) : parsed.data.items.length === 0 ? (
          <div className="p-4">
            <EmptyState title="No farmers found">
              {query.search || query.status
                ? 'Try different filters.'
                : 'Register the first farmer to get started.'}
            </EmptyState>
          </div>
        ) : (
          <>
            <Table caption="Farmers" bare>
              <thead>
                <tr>
                  <Th>Farmer</Th>
                  <Th>Primary contact</Th>
                  <Th>Location</Th>
                  <Th>Products supplied</Th>
                  <Th>Last supply update</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {parsed.data.items.map((f) => (
                  <tr key={f.id}>
                    <Td>
                      <span className="flex items-center gap-2.5">
                        <Avatar name={f.name} tone="light" size="sm" />
                        <span className="min-w-0">
                          <Link
                            className="block font-semibold hover:underline"
                            href={`/farmers/${f.id}` as Route}
                          >
                            {f.name}
                          </Link>
                          <small className="block text-[11.5px] text-ink-3">{f.supplierCode}</small>
                        </span>
                      </span>
                    </Td>
                    <Td className="font-medium tabular-nums">{f.primaryPhone ?? '—'}</Td>
                    <Td>
                      <span className="block font-medium">{f.villageLocality ?? '—'}</span>
                      <span className="block text-[11.5px] text-ink-3">
                        {[f.mandal, f.district].filter(Boolean).join(', ') || '—'}
                      </span>
                    </Td>
                    <Td className="max-w-[260px] truncate">
                      {f.productsSupplied.length ? f.productsSupplied.join(', ') : '—'}
                    </Td>
                    <Td className="text-ink-2">{formatDateTimeIst(f.lastSupplyUpdateAt)}</Td>
                    <Td>
                      <Badge tone={statusTone(f.status)}>{SUPPLIER_STATUS_LABELS[f.status]}</Badge>
                    </Td>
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
