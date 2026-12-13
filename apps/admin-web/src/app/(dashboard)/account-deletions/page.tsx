import {
  ACCOUNT_DELETION_STATUS_LABELS,
  type AccountDeletionStatus,
  DELETION_BLOCKER_MESSAGES,
  type DeletionBlocker,
} from '@samkrushi/shared';
import type { Metadata } from 'next';
import {
  Alert,
  Badge,
  EmptyState,
  formatDateTimeIst,
  PageHeader,
  Table,
  Td,
  Th,
  Card,
  Segmented,
  Toolbar,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { CustomersTabs } from '../section-tabs';
import { DecideDeletionButtons, FinishDeletionButton } from './buttons';

export const metadata: Metadata = { title: 'Account deletions' };

interface DeletionRow {
  id: string;
  version: number;
  status: AccountDeletionStatus;
  reasonText: string | null;
  createdAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  completedAt: string | null;
  customerName: string | null;
  phone: string | null;
  orderCount: number;
  blockers: DeletionBlocker[];
}

/**
 * Customer account deletion requests (decision 46): support_agent and
 * super_admin. Approval anonymises the customer; orders, payments and
 * refunds stay for legal/tax records.
 */
export default async function AccountDeletionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireCapability('workSupport');
  const raw = await searchParams;
  const status = raw.status === 'all' ? 'all' : 'open';
  const supabase = await createSupabaseServerClient();
  const [{ data, error }, open] = await Promise.all([
    supabase.rpc('admin_list_deletion_requests', { p_status: status }),
    status === 'open'
      ? Promise.resolve(null)
      : supabase.rpc('admin_list_deletion_requests', { p_status: 'open' }),
  ]);
  const rows = (data ?? []) as unknown as DeletionRow[];
  const openData = status === 'open' ? data : open?.data;
  const openCount = !error && Array.isArray(openData) ? openData.length : undefined;

  return (
    <>
      <PageHeader
        title="Customers"
        breadcrumb={[{ label: 'Customers', href: '/customers' }, { label: 'Account deletions' }]}
        description="Requests from the app and the public delete-account page. Approve only when no order or refund is still open; anonymised data can’t be restored."
      />
      <Card flush>
        <CustomersTabs active="deletions" deletions={openCount} />
        <Toolbar>
          <Segmented
            label="Request status"
            items={[
              { href: '/account-deletions', label: 'Open', active: status === 'open' },
              { href: '/account-deletions?status=all', label: 'All', active: status === 'all' },
            ]}
          />
        </Toolbar>
        {error ? (
          <div className="p-4">
            <Alert tone="danger">Requests could not be loaded. Reload the page.</Alert>
          </div>
        ) : !rows.length ? (
          <div className="p-4">
            <EmptyState
              title={status === 'open' ? 'No open deletion requests' : 'No deletion requests yet'}
            />
          </div>
        ) : (
          <Table caption="Account deletion requests" bare>
            <thead>
              <tr>
                <Th>Customer</Th>
                <Th>Requested</Th>
                <Th>Status</Th>
                <Th>Checks</Th>
                <Th />
              </tr>
            </thead>
            <tbody data-testid="deletion-requests">
              {rows.map((r) => (
                <tr key={r.id}>
                  <Td>
                    {r.customerName ?? (r.status === 'completed' ? 'Deleted account' : 'Customer')}
                    <span className="block text-xs text-ink-3">
                      {r.phone ?? '—'} · {r.orderCount} orders
                    </span>
                    {r.reasonText ? (
                      <span className="block text-xs text-ink-2">“{r.reasonText}”</span>
                    ) : null}
                  </Td>
                  <Td className="text-xs text-ink-3">{formatDateTimeIst(r.createdAt)}</Td>
                  <Td>
                    <Badge
                      tone={
                        r.status === 'requested'
                          ? 'warning'
                          : r.status === 'completed'
                            ? 'success'
                            : 'neutral'
                      }
                    >
                      {ACCOUNT_DELETION_STATUS_LABELS[r.status]}
                    </Badge>
                    {r.decisionNote ? (
                      <span className="block text-xs text-ink-3">{r.decisionNote}</span>
                    ) : null}
                  </Td>
                  <Td className="max-w-xs text-xs">
                    {r.blockers.length && r.status === 'requested' ? (
                      <ul className="space-y-1 text-brand-deep">
                        {r.blockers.map((b) => (
                          <li key={b}>{DELETION_BLOCKER_MESSAGES[b]}</li>
                        ))}
                      </ul>
                    ) : r.status === 'requested' ? (
                      <span className="text-brand-deep">No open orders or refunds</span>
                    ) : null}
                  </Td>
                  <Td>
                    {r.status === 'requested' ? (
                      <DecideDeletionButtons
                        deletionId={r.id}
                        version={r.version}
                        blocked={r.blockers.length > 0}
                      />
                    ) : r.status === 'processing' ? (
                      <FinishDeletionButton deletionId={r.id} />
                    ) : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
