import { businessDateSchema } from '@samkrushi/shared';
import type { Metadata } from 'next';
import {
  Alert,
  buttonClass,
  Card,
  EmptyState,
  PageHeader,
  Pagination,
  Table,
  Td,
  Th,
  Toolbar,
  toolbarInputClass,
  Who,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ActionPill, type AuditField, AuditEventDetail } from './event-detail';

export const metadata: Metadata = { title: 'Audit History' };

const PAGE_SIZE = 50;
const ENTITY_TYPES = [
  'suppliers',
  'supplier_contacts',
  'farmer_profiles',
  'supply_confirmations',
  'products',
  'product_skus',
  'categories',
  'product_images',
  'staff_profiles',
  'user_roles',
  'app_settings',
  'policy_versions',
  'day_pack_types',
  'nutrition_targets',
] as const;

type Search = {
  entity?: string;
  entityId?: string;
  action?: string;
  from?: string;
  to?: string;
  page?: string;
};

/** IST calendar day → UTC instant bounds. */
const istStart = (date: string) => `${date}T00:00:00+05:30`;

const WHEN = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
const WHEN_FULL = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const MAX_VALUE = 200;
function show(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > MAX_VALUE ? `${text.slice(0, MAX_VALUE)}…` : text;
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/** The fields an event changed: every field of an insert or delete, the differing ones otherwise. */
function changedFields(before: unknown, after: unknown): AuditField[] {
  const b = asRecord(before);
  const a = asRecord(after);
  const keys = [...new Set([...Object.keys(b ?? {}), ...Object.keys(a ?? {})])].sort();
  return keys
    .filter((key) => !b || !a || JSON.stringify(b[key]) !== JSON.stringify(a[key]))
    .map((key) => ({ field: key, before: show(b?.[key]), after: show(a?.[key]) }));
}

/** Audit history (m1 design 19): filters, the events table and an event detail drawer. */
export default async function AuditPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireCapability('viewAudit');
  const raw = await searchParams;
  const page = Math.max(1, Number(raw.page) || 1);
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from('audit_logs')
    .select(
      'id, occurred_at, actor_user_id, actor_role, action, entity_type, entity_id, reason, before_data, after_data, request_id, source',
      {
        count: 'exact',
      },
    )
    .order('occurred_at', { ascending: false })
    .order('id', { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  if (raw.entity && (ENTITY_TYPES as readonly string[]).includes(raw.entity))
    query = query.eq('entity_type', raw.entity);
  if (raw.entityId && raw.entityId.length <= 200)
    query = query.eq('entity_id', raw.entityId.trim());
  if (raw.action && /^[a-z_.]{1,80}$/.test(raw.action))
    query = query.ilike('action', `%${raw.action}%`);
  if (raw.from && businessDateSchema.safeParse(raw.from).success)
    query = query.gte('occurred_at', istStart(raw.from));
  if (raw.to && businessDateSchema.safeParse(raw.to).success) {
    const end = new Date(istStart(raw.to));
    end.setUTCDate(end.getUTCDate() + 1);
    query = query.lt('occurred_at', end.toISOString());
  }

  const { data: rows, count, error } = await query;
  const actorIds = [
    ...new Set((rows ?? []).map((r) => r.actor_user_id).filter((id): id is string => Boolean(id))),
  ];
  const { data: names } = actorIds.length
    ? await supabase.rpc('staff_display_names', { p_user_ids: actorIds })
    : { data: [] as { user_id: string; full_name: string }[] };
  const nameById = new Map((names ?? []).map((n) => [n.user_id, n.full_name]));
  const totalItems = count ?? 0;

  const hrefFor = (p: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...raw, page: String(p) }))
      if (value) params.set(key, value);
    return `/audit?${params.toString()}`;
  };

  return (
    <>
      <PageHeader
        title="Audit history"
        breadcrumb={[{ label: 'Admin' }, { label: 'Audit history' }]}
        description="Append-only record of every important change. Visible to super admins only; phone numbers are masked and private keys redacted."
      />
      <Card flush>
        <form method="get">
          <Toolbar>
            <select
              name="entity"
              defaultValue={raw.entity ?? ''}
              aria-label="Entity"
              className={toolbarInputClass}
            >
              <option value="">Entity: Any</option>
              {ENTITY_TYPES.map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </select>
            <input
              name="action"
              defaultValue={raw.action}
              placeholder="Action, e.g. update"
              aria-label="Action"
              className={`${toolbarInputClass} w-44`}
            />
            <input
              name="from"
              type="date"
              defaultValue={raw.from}
              aria-label="From (IST)"
              className={toolbarInputClass}
            />
            <input
              name="to"
              type="date"
              defaultValue={raw.to}
              aria-label="To (IST)"
              className={toolbarInputClass}
            />
            <input
              name="entityId"
              defaultValue={raw.entityId}
              placeholder="Entity ID"
              aria-label="Entity ID"
              className={`${toolbarInputClass} min-w-48 flex-1`}
            />
            <button type="submit" className={buttonClass('secondary')}>
              Apply
            </button>
          </Toolbar>
        </form>

        {error ? (
          <div className="p-4">
            <Alert tone="danger">Audit history could not be loaded.</Alert>
          </div>
        ) : !rows?.length ? (
          <div className="p-4">
            <EmptyState title="No audit entries match these filters" />
          </div>
        ) : (
          <>
            <Table caption="Audit events" bare>
              <thead>
                <tr>
                  <Th>When</Th>
                  <Th>Actor</Th>
                  <Th>Action</Th>
                  <Th>Entity</Th>
                  <Th>Reason</Th>
                  <Th>Request</Th>
                  <Th>
                    <span className="sr-only">Details</span>
                  </Th>
                </tr>
              </thead>
              <tbody data-testid="audit-list">
                {rows.map((r) => {
                  // Staff by name; customers have no staff name, so their id stays in the drawer.
                  const actorName = r.actor_user_id
                    ? (nameById.get(r.actor_user_id) ??
                      (r.actor_role === 'customer'
                        ? 'Customer'
                        : `${r.actor_user_id.slice(0, 8)}…`))
                    : 'System';
                  const actorRole = r.actor_role ?? r.source;
                  return (
                    <tr key={r.id}>
                      <Td className="font-mono text-xs whitespace-nowrap">
                        {WHEN.format(new Date(r.occurred_at))}
                      </Td>
                      <Td>
                        <Who name={actorName} sub={actorRole} />
                      </Td>
                      <Td>
                        <ActionPill action={r.action} />
                      </Td>
                      <Td>
                        <span className="block font-medium">{r.entity_type}</span>
                        <small className="block max-w-[220px] truncate font-mono text-[11px] text-ink-3">
                          {r.entity_id}
                        </small>
                      </Td>
                      <Td className="max-w-[260px] text-ink-2">
                        {r.reason ? <span className="line-clamp-2">{r.reason}</span> : '—'}
                      </Td>
                      <Td className="max-w-[140px] truncate font-mono text-[11px] text-ink-3">
                        {r.request_id ?? '—'}
                      </Td>
                      <Td className="w-12">
                        <AuditEventDetail
                          event={{
                            action: r.action,
                            title: `${r.entity_type} · ${r.entity_id}`,
                            when: WHEN_FULL.format(new Date(r.occurred_at)),
                            requestId: r.request_id,
                            actorName,
                            actorSub: `${actorRole} · source: ${r.source}${r.actor_user_id && !nameById.has(r.actor_user_id) ? ` · user ${r.actor_user_id}` : ''}`,
                            reason: r.reason,
                            fields: changedFields(r.before_data, r.after_data),
                          }}
                        />
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination
              inCard
              page={page}
              totalPages={Math.ceil(totalItems / PAGE_SIZE)}
              totalItems={totalItems}
              hrefFor={hrefFor}
            />
          </>
        )}
      </Card>
    </>
  );
}
