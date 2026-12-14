import {
  HEALTH_CHECK_LABELS,
  HEALTH_CHECKS,
  healthAlerts,
  NOTIFICATION_EVENT_LABELS,
  type NotificationEvent,
} from '@samkrushi/shared';
import type { Metadata } from 'next';
import { Icon } from '@/components/ui/icons';
import {
  Alert,
  Badge,
  buttonClass,
  Card,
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
 * System health (master §13.11, decision 56; m2 design 26): scheduled jobs, notifications,
 * payments, refunds, stock, COD and account deletions at a glance, for
 * super_admin, operations and finance. Counts only; no customer details.
 * Runbooks: docs/runbooks/incidents.md.
 */
export default async function SystemHealthPage() {
  await requireCapability('viewSystemHealth');
  const health = await loadSystemHealth();
  const header = (checkedAt?: string) => (
    <PageHeader
      title="System health"
      breadcrumb={[{ label: 'Admin' }, { label: 'System health' }]}
      description={`${checkedAt ? `Checked ${checkedAt}. ` : ''}A failing check also shows on Overview and in staff notifications.`}
      actions={
        // The page reads every check when it loads, so checking again is a reload.
        <a href="/system-health" className={buttonClass('secondary')}>
          <Icon name="refresh" size={16} />
          Check again
        </a>
      }
    />
  );
  if (!health) {
    return (
      <>
        {header()}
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
  const today = health.notificationsToday;

  return (
    <>
      {header(formatDateTimeIst(health.generatedAt))}

      <div
        className="mb-[18px] grid gap-[18px] sm:grid-cols-2 xl:grid-cols-4"
        data-testid="health-checks"
      >
        {ordered.map((check) => (
          <div
            key={check.key}
            className="flex flex-col gap-2 rounded-2xl border border-line bg-white px-[18px] py-4"
            data-testid={`health-${check.key}`}
          >
            <div className="flex items-start justify-between gap-2 text-[12.5px] font-medium text-ink-2">
              <span>{HEALTH_CHECK_LABELS[check.key].title}</span>
              <Badge tone={TONE[check.severity]}>{SEVERITY_LABEL[check.severity]}</Badge>
            </div>
            <p className="text-[28px] leading-8 font-bold tracking-[-0.6px] tabular-nums">
              {check.count}
            </p>
          </div>
        ))}
      </div>

      <Card
        title="Problems"
        description={alerts.length ? `${alerts.length} open` : 'Nothing needs attention.'}
        className="mb-[18px]"
        flush
      >
        {alerts.length ? (
          <ul>
            {alerts.map((check) => (
              <li key={check.key} className="flex items-start gap-3 border-t border-line px-4 py-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-tint text-brand-deep">
                  <Icon name="alert" size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block text-[13.5px] font-semibold">
                    {check.count} · {HEALTH_CHECK_LABELS[check.key].title}
                  </b>
                  <small className="block text-xs text-ink-2">
                    {HEALTH_CHECK_LABELS[check.key].action}
                  </small>
                </span>
                <Badge tone={TONE[check.severity]}>{SEVERITY_LABEL[check.severity]}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <div className="border-t border-line px-4 py-3">
            <Alert tone="success">All checks are OK.</Alert>
          </div>
        )}
      </Card>

      <Card
        title="Customer notifications today"
        description="Skipped: no device, no phone number or the channel is off."
        className="mb-[18px]"
      >
        <dl
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
          data-testid="notifications-today"
          aria-label={`Sent ${today.sent}, waiting ${today.pending}, failed ${today.failed}, skipped ${today.skipped}`}
        >
          {(
            [
              ['Sent', today.sent],
              ['Waiting', today.pending],
              ['Failed', today.failed],
              ['Skipped', today.skipped],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="rounded-xl bg-surface px-3.5 py-3">
              <dt className="text-xs text-ink-2">{label}</dt>
              <dd className="text-xl font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card title="Recent notification failures" className="mb-[18px]" flush>
        {health.recentNotificationFailures.length ? (
          <Table caption="Recent notification failures" bare>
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
            <tbody>
              {health.recentNotificationFailures.map((f, i) => (
                <tr key={`${f.at}-${i}`}>
                  <Td className="text-ink-2">{formatDateTimeIst(f.at)}</Td>
                  <Td className="font-medium">
                    {NOTIFICATION_EVENT_LABELS[f.event as NotificationEvent] ?? f.event}
                  </Td>
                  <Td>{f.channel === 'sms' ? 'SMS' : 'Push'}</Td>
                  <Td>{f.orderNumber ?? '—'}</Td>
                  <Td className="text-right tabular-nums">{f.attempts}</Td>
                  <Td className="text-ink-2">{f.error ?? ''}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <p className="border-t border-line px-4 py-3 text-[13px] text-ink-2">
            No failed notifications.
          </p>
        )}
      </Card>

      <Card title="Recent job failures" flush>
        {health.recentJobFailures.length ? (
          <Table caption="Recent job failures" bare>
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Job</Th>
                <Th>Error</Th>
              </tr>
            </thead>
            <tbody>
              {health.recentJobFailures.map((f, i) => (
                <tr key={`${f.at}-${i}`}>
                  <Td className="text-ink-2">{formatDateTimeIst(f.at)}</Td>
                  <Td className="font-mono text-xs font-semibold">{f.job}</Td>
                  <Td className="text-ink-2">{f.error ?? ''}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <p className="border-t border-line px-4 py-3 text-[13px] text-ink-2">
            No failed job runs.
          </p>
        )}
      </Card>
    </>
  );
}
