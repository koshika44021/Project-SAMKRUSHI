import {
  HEALTH_CHECK_LABELS,
  HEALTH_CHECKS,
  healthAlerts,
  NOTIFICATION_EVENT_LABELS,
  type NotificationEvent,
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
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { loadSystemHealth } from '@/lib/server/system-health';

export const metadata: Metadata = { title: 'System health' };
export const dynamic = 'force-dynamic';

const TONE = { critical: 'danger', warning: 'warning', ok: 'success' } as const;
const SEVERITY_LABEL = { critical: 'Critical', warning: 'Needs attention', ok: 'OK' } as const;

/**
 * System health (master §13.11, decision 56): scheduled jobs, notifications,
 * payments, refunds, stock, COD and account deletions at a glance, for
 * super_admin, operations and finance. Counts only; no customer details.
 * Runbooks: docs/runbooks/incidents.md.
 */
export default async function SystemHealthPage() {
  await requireCapability('viewSystemHealth');
  const health = await loadSystemHealth();
  if (!health) {
    return (
      <>
        <PageHeader title="System health" />
        <Alert tone="danger">System health could not be loaded. Reload the page.</Alert>
      </>
    );
  }
  const alerts = healthAlerts(health);
  const byKey = new Map(health.checks.map((c) => [c.key, c]));
  const ordered = [
    ...alerts,
    ...HEALTH_CHECKS.map((k) => byKey.get(k)).filter((c) => c && c.severity === 'ok'),
  ].filter((c): c is NonNullable<typeof c> => Boolean(c));

  return (
    <>
      <PageHeader
        title="System health"
        description={`Checked ${formatDateTimeIst(health.generatedAt)}. Reload to check again.`}
      />
      {alerts.length ? (
        <div className="mb-4">
          <Alert tone={alerts.some((a) => a.severity === 'critical') ? 'danger' : 'warning'}>
            {alerts.length} {alerts.length === 1 ? 'check needs' : 'checks need'} attention.
          </Alert>
        </div>
      ) : (
        <div className="mb-4">
          <Alert tone="success">All checks are OK.</Alert>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="health-checks">
        {ordered.map((check) => (
          <div
            key={check.key}
            className="rounded-lg border border-slate-200 bg-white p-4"
            data-testid={`health-${check.key}`}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="font-medium">{HEALTH_CHECK_LABELS[check.key].title}</p>
              <Badge tone={TONE[check.severity]}>{SEVERITY_LABEL[check.severity]}</Badge>
            </div>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{check.count}</p>
            {check.severity !== 'ok' ? (
              <p className="mt-1 text-xs text-slate-600">{HEALTH_CHECK_LABELS[check.key].action}</p>
            ) : null}
          </div>
        ))}
      </div>

      <h2 className="mt-8 mb-2 text-lg font-semibold">Customer notifications today</h2>
      <p className="mb-4 text-sm text-slate-700" data-testid="notifications-today">
        Sent {health.notificationsToday.sent} · waiting {health.notificationsToday.pending} · failed{' '}
        {health.notificationsToday.failed} · skipped {health.notificationsToday.skipped} (no device,
        no phone or channel off)
      </p>

      <h2 className="mt-6 mb-2 text-lg font-semibold">Recent notification failures</h2>
      {health.recentNotificationFailures.length ? (
        <Table caption="Recent notification failures">
          <thead>
            <tr>
              <Th>When</Th>
              <Th>Event</Th>
              <Th>Channel</Th>
              <Th>Order</Th>
              <Th className="text-right">Attempts</Th>
              <Th>Error</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {health.recentNotificationFailures.map((f, i) => (
              <tr key={`${f.at}-${i}`}>
                <Td>{formatDateTimeIst(f.at)}</Td>
                <Td>{NOTIFICATION_EVENT_LABELS[f.event as NotificationEvent] ?? f.event}</Td>
                <Td>{f.channel === 'sms' ? 'SMS' : 'Push'}</Td>
                <Td>{f.orderNumber ?? '—'}</Td>
                <Td className="text-right">{f.attempts}</Td>
                <Td>{f.error ?? ''}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <EmptyState title="No failed notifications" />
      )}

      <h2 className="mt-6 mb-2 text-lg font-semibold">Recent job failures</h2>
      {health.recentJobFailures.length ? (
        <Table caption="Recent job failures">
          <thead>
            <tr>
              <Th>When</Th>
              <Th>Job</Th>
              <Th>Error</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {health.recentJobFailures.map((f, i) => (
              <tr key={`${f.at}-${i}`}>
                <Td>{formatDateTimeIst(f.at)}</Td>
                <Td>{f.job}</Td>
                <Td>{f.error ?? ''}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <EmptyState title="No failed job runs" />
      )}
    </>
  );
}
