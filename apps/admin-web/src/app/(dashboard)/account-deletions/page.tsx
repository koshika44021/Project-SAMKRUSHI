import {
  ACCOUNT_DELETION_STATUS_LABELS,
  type AccountDeletionStatus,
  DELETION_BLOCKER_MESSAGES,
  type DeletionBlocker,
} from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import {
  Alert,
  Badge,
  buttonClass,
  EmptyState,
  formatDateTimeIst,
  PageHeader,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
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
  const { data, error } = await supabase.rpc('admin_list_deletion_requests', { p_status: status });
  const rows = (data ?? []) as unknown as DeletionRow[];

  return (
    <>
      <PageHeader
        title="Account deletions"
        description="Customers re-verify their phone before asking. Approve only when no order or refund is still open."
        actions={
          <>
            <Link
              href={'/account-deletions' as Route}
              className={buttonClass(status === 'open' ? 'primary' : 'secondary')}
            >
              Open
            </Link>
            <Link
              href={'/account-deletions?status=all' as Route}
              className={buttonClass(status === 'all' ? 'primary' : 'secondary')}
            >
              All
            </Link>
          </>
        }
      />
      {error ? (
        <Alert tone="danger">Requests could not be loaded. Reload the page.</Alert>
      ) : !rows.length ? (
        <EmptyState
          title={status === 'open' ? 'No open deletion requests' : 'No deletion requests yet'}
        />
      ) : (
        <Table caption="Account deletion requests">
          <thead>
            <tr>
              <Th>Customer</Th>
              <Th>Requested</Th>
              <Th>Status</Th>
              <Th>Checks</Th>
              <Th />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100" data-testid="deletion-requests">
            {rows.map((r) => (
              <tr key={r.id}>
                <Td>
                  {r.customerName ?? (r.status === 'completed' ? 'Deleted account' : 'Customer')}
                  <span className="block text-xs text-slate-500">
                    {r.phone ?? '—'} · {r.orderCount} orders
                  </span>
                  {r.reasonText ? (
                    <span className="block text-xs text-slate-600">“{r.reasonText}”</span>
                  ) : null}
                </Td>
                <Td className="text-xs text-slate-500">{formatDateTimeIst(r.createdAt)}</Td>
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
                    <span className="block text-xs text-slate-500">{r.decisionNote}</span>
                  ) : null}
                </Td>
                <Td className="max-w-xs text-xs">
                  {r.blockers.length && r.status === 'requested' ? (
                    <ul className="space-y-1 text-amber-800">
                      {r.blockers.map((b) => (
                        <li key={b}>{DELETION_BLOCKER_MESSAGES[b]}</li>
                      ))}
                    </ul>
                  ) : r.status === 'requested' ? (
                    <span className="text-emerald-700">No open orders or refunds</span>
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
    </>
  );
}
