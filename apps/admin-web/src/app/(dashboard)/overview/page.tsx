import {
  addBusinessDays,
  formatBusinessDate,
  HEALTH_CHECK_LABELS,
  healthAlerts,
} from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/components/ui/icons';
import {
  Alert,
  Badge,
  buttonClass,
  Card,
  EmptyState,
  Kpi,
  PageHeader,
  ProgressBar,
  Segmented,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { can, requireStaff } from '@/lib/auth/session';
import { resolveBusinessDate } from '@/lib/server/business-date';
import { procurementWidgetsSchema } from '@/lib/server/inventory-schemas';
import { overviewSchema, recentUpdatesSchema, supplySeriesSchema } from '@/lib/server/rpc-schemas';
import { loadSystemHealth } from '@/lib/server/system-health';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { greeting } from './format';
import { RecentUpdates } from './recent-updates';
import { SupplyChart } from './supply-chart';

export const metadata: Metadata = { title: 'Overview' };

const SHORT_DAY = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const chipLabel = (date: string) => SHORT_DAY.format(new Date(`${date}T00:00:00Z`));

function AttentionRow({
  icon,
  title,
  sub,
  count,
  testId,
}: {
  icon: IconName;
  title: string;
  sub: ReactNode;
  count: number;
  testId?: string;
}) {
  return (
    <div
      className="flex items-center gap-3 px-[18px] py-2.5 [&+&]:border-t [&+&]:border-line"
      data-testid={testId}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-tint text-brand-deep">
        <Icon name={icon} size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold">{title}</p>
        <div className="text-xs text-ink-3">{sub}</div>
      </div>
      <Badge tone={count > 0 ? 'danger' : 'neutral'} dot={false}>
        {count}
      </Badge>
    </div>
  );
}

/**
 * Overview (m1 Overview design; ADR-0018 §7): greeting, date chips, the inventory and supply
 * KPIs, the farmer-confirmed supply chart, what needs attention, low supply and the Recent
 * updates feed. Every block follows the caller's roles; the database re-checks them.
 */
export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; days?: string }>;
}) {
  const session = await requireStaff();
  const raw = await searchParams;
  const { selected, today } = resolveBusinessDate(raw.date);
  const days = raw.days === '30' ? 30 : 8;
  const supplyRoles = can(session, 'viewSupply');

  const supabase = await createSupabaseServerClient();
  const [{ data, error }, widgets, health, series, updates] = await Promise.all([
    supabase.rpc('dashboard_overview', { p_business_date: selected }),
    supabase.rpc('dashboard_procurement_widgets'),
    can(session, 'viewSystemHealth') ? loadSystemHealth() : Promise.resolve(null),
    supplyRoles
      ? supabase.rpc('dashboard_supply_series', { p_end_date: selected, p_days: days })
      : Promise.resolve(null),
    supabase.rpc('dashboard_recent_updates', { p_limit: 8 }),
  ]);
  const parsed = overviewSchema.safeParse(data);
  const inventory = procurementWidgetsSchema.safeParse(widgets.data);
  const chart = series && !series.error ? supplySeriesSchema.safeParse(series.data) : null;
  const feed = updates.error ? null : recentUpdatesSchema.safeParse(updates.data);
  const alerts = health ? healthAlerts(health) : [];
  const now = new Date();

  const hrefWith = (changes: { date?: string; days?: number }) => {
    const params = new URLSearchParams();
    const date = changes.date ?? selected;
    const range = changes.days ?? days;
    if (date !== today) params.set('date', date);
    if (range !== 8) params.set('days', String(range));
    const qs = params.toString();
    return qs ? `/overview?${qs}` : '/overview';
  };
  const chips = [today, addBusinessDays(today, 1), addBusinessDays(today, 2)];
  if (!chips.includes(selected)) chips.push(selected);

  return (
    <>
      <PageHeader
        title={greeting(session.fullName, now)}
        description={`Here’s the supply picture for ${formatBusinessDate(selected)}.`}
        actions={
          <>
            <Segmented
              label="Business date"
              items={chips.map((date) => ({
                href: hrefWith({ date }),
                label: date === today ? 'Today' : chipLabel(date),
                active: date === selected,
              }))}
            />
            {can(session, 'manageSupply') ? (
              <Link
                href={`/availability/supply/new?date=${selected}` as Route}
                className={buttonClass('primary')}
              >
                <Icon name="plus" size={16} />
                Add supply
              </Link>
            ) : null}
          </>
        }
      />
      {selected !== today ? (
        <div className="mb-[18px]">
          <Alert tone="warning">
            Showing <strong>{formatBusinessDate(selected)}</strong>. Today&apos;s business date is{' '}
            {formatBusinessDate(today)}.
          </Alert>
        </div>
      ) : null}
      {alerts.length ? (
        <div className="mb-[18px]" data-testid="health-badge">
          <Alert
            tone={alerts.some((a) => a.severity === 'critical') ? 'danger' : 'warning'}
            title="System health"
          >
            {alerts.length} {alerts.length === 1 ? 'check needs' : 'checks need'} attention:{' '}
            {alerts.map((a) => HEALTH_CHECK_LABELS[a.key].title).join(', ')}.{' '}
            <Link className="font-medium underline" href={'/system-health' as Route}>
              Open System health
            </Link>
          </Alert>
        </div>
      ) : null}
      {inventory.success && inventory.data.inventoryWidgets ? (
        <div
          className="mb-[18px] grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
          data-testid="inventory-widgets"
        >
          <Kpi
            testId="kpi-pos-awaiting"
            icon="clipboard"
            label="POs awaiting receipt"
            value={inventory.data.posAwaitingReceipt}
            note="Purchase orders sent or partially received."
          />
          <Kpi
            testId="kpi-draft-receipts"
            icon="clipboardCheck"
            label="Draft receipts"
            value={inventory.data.draftReceipts}
            note="Recorded but not posted; not yet stock."
          />
          <Kpi
            testId="kpi-held-batches"
            icon="layers"
            label="Batches on hold"
            value={inventory.data.heldBatches}
            note="Held stock is never available."
          />
          <Kpi
            testId="kpi-recalled-batches"
            icon="alert"
            label="Recalled batches"
            value={inventory.data.recalledBatches}
            note="Kept for traceability; never available."
          />
          <Kpi
            testId="kpi-open-exceptions"
            icon="alert"
            label="Open exceptions"
            value={inventory.data.openExceptions}
            note="Shortfalls, returned reservations and over-receipts to resolve."
          />
        </div>
      ) : null}

      {error || !parsed.success ? (
        <Alert tone="danger" title="The overview could not be loaded.">
          Reload the page to try again.
        </Alert>
      ) : !parsed.data.supplyWidgets ? (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <EmptyState title="No supply widgets for your role">
            Your role does not include farmer supply. Use the navigation to reach your areas.
          </EmptyState>
          <RecentUpdates
            updates={feed?.success ? feed.data : null}
            now={now}
            showAudit={can(session, 'viewAudit')}
          />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi
              testId="kpi-active-farmers"
              icon="sprout"
              label="Active farmers"
              value={parsed.data.activeFarmers ?? 0}
              note="Farmers with status Active (any date)."
            />
            <Kpi
              testId="kpi-available-products"
              icon="leaf"
              label="Products available to list"
              value={parsed.data.activeProductsWithAvailability ?? 0}
              note="Active products whose sellable quantity for this date is above zero."
            />
            <Kpi
              testId="kpi-active-supply"
              icon="clipboard"
              label={`Supply records for ${chipLabel(selected)}`}
              value={parsed.data.activeSupplyRecords ?? 0}
              note="Active farmer-confirmed records for this date with quantity above zero."
            />
            <Kpi
              testId="kpi-expired"
              icon="clock"
              label="Expired, still active"
              value={parsed.data.expiredActiveRecords ?? 0}
              note="Active records from the last 7 days whose date has passed (need reconfirmation; never carried forward)."
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Card
              title="Farmer-confirmed supply"
              description="Products sold by weight, by business date. Hover a bar for bunches and pieces."
              actions={
                <Segmented
                  label="Chart range"
                  items={[
                    { href: hrefWith({ days: 8 }), label: '8 days', active: days === 8 },
                    { href: hrefWith({ days: 30 }), label: '30 days', active: days === 30 },
                  ]}
                />
              }
            >
              {chart?.success ? (
                <SupplyChart series={chart.data} />
              ) : (
                <p className="text-[12.5px] text-ink-3">The chart could not be loaded.</p>
              )}
            </Card>

            <Card flush title="Needs attention" testId="needs-attention">
              <div className="pb-1.5">
                <AttentionRow
                  icon="alert"
                  title="Zero supply"
                  testId="zero-supply-list"
                  count={parsed.data.zeroSupplyProducts?.length ?? 0}
                  sub={
                    parsed.data.zeroSupplyProducts?.length
                      ? `${parsed.data.zeroSupplyProducts
                          .slice(0, 6)
                          .map((p) => p.name)
                          .join(', ')}${
                          parsed.data.zeroSupplyProducts.length > 6
                            ? ` and ${parsed.data.zeroSupplyProducts.length - 6} more`
                            : ''
                        }`
                      : 'Every active product has supply for this date.'
                  }
                />
                <AttentionRow
                  icon="clock"
                  title="Expired supply records"
                  count={parsed.data.expiredActiveRecords ?? 0}
                  sub="Past business date, still active."
                />
                <AttentionRow
                  icon="clipboard"
                  title="Inactive records for this date"
                  count={parsed.data.inactiveRecordsForDate ?? 0}
                  sub="Withdrawn or corrected supply."
                />
                <AttentionRow
                  icon="sprout"
                  title="Inactive farmers with supply"
                  count={parsed.data.inactiveFarmersWithFutureSupply ?? 0}
                  sub="Excluded from availability."
                />
              </div>
            </Card>
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Card
              flush
              title={`Low supply for ${chipLabel(selected)}`}
              description="At or below the product's low-supply threshold"
              actions={
                <Link
                  href={`/availability?date=${selected}` as Route}
                  className={buttonClass('secondary', undefined, 'sm')}
                >
                  Open availability
                </Link>
              }
            >
              {parsed.data.lowSupplyProducts?.length ? (
                <Table caption="Low-supply products" bare>
                  <thead>
                    <tr>
                      <Th>Product</Th>
                      <Th>Available to list</Th>
                      <Th className="text-right">Threshold</Th>
                    </tr>
                  </thead>
                  <tbody data-testid="low-supply-list">
                    {parsed.data.lowSupplyProducts.map((p) => {
                      const threshold = Number(p.threshold);
                      const ratio =
                        threshold > 0 ? (Number(p.sellableQuantity) / threshold) * 100 : 0;
                      return (
                        <tr key={p.productId}>
                          <Td>
                            <span className="block font-semibold">{p.name}</span>
                            <span className="block text-[11.5px] text-ink-3">{p.unit}</span>
                          </Td>
                          <Td>
                            <span className="flex items-center gap-2.5">
                              <span className="w-full max-w-[220px] flex-1">
                                <ProgressBar
                                  value={ratio}
                                  label={`${p.name}: ${p.sellableQuantity} of ${p.threshold} ${p.unit}`}
                                />
                              </span>
                              <span className="font-medium whitespace-nowrap tabular-nums">
                                {p.sellableQuantity} {p.unit}
                              </span>
                            </span>
                          </Td>
                          <Td className="text-right text-ink-2 tabular-nums">
                            {p.threshold} {p.unit}
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              ) : (
                <p className="px-[18px] pb-4 text-[12.5px] text-ink-2">
                  No product is at or below its configured low-supply threshold.
                </p>
              )}
            </Card>
            <RecentUpdates
              updates={feed?.success ? feed.data : null}
              now={now}
              showAudit={can(session, 'viewAudit')}
            />
          </div>
          <p className="text-xs text-ink-3">
            Sellable quantity = active stock on hand + open farmer-confirmed supply − reservations
            (no double counting once supply is received). Units are never combined across products.
          </p>
        </div>
      )}
    </>
  );
}
