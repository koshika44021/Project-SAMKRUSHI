import {
  addBusinessDays,
  formatBusinessDate,
  formatInr,
  REPORT_LABELS,
  type ReportKey,
  reportKeySchema,
  reportRangeSchema,
  toBusinessDate,
} from '@samkrushi/shared';
import type { Metadata } from 'next';
import { Icon } from '@/components/ui/icons';
import {
  Alert,
  buttonClass,
  EmptyState,
  Kpi,
  Note,
  PageHeader,
  Table,
  Td,
  Th,
  toolbarInputClass,
} from '@/components/ui/primitives';
import { can, requireCapability } from '@/lib/auth/session';
import { type CellKind, displayDate, loadReport } from '@/lib/server/reports';
import { ReportsNav } from './reports-nav';

export const metadata: Metadata = { title: 'Reports' };

function cell(kind: CellKind, value: string | number | null) {
  if (value === null || value === '') return '—';
  if (kind === 'money' && typeof value === 'number') return formatInr(value);
  if (kind === 'percent') return `${value}%`;
  if (kind === 'date') return displayDate(value);
  return String(value);
}

const numeric = (kind: CellKind) => kind === 'money' || kind === 'count' || kind === 'percent';

/**
 * Finance reports (WEB_ADMIN §15, ADR-0017 decision 53; m2 design 24): finance_admin and
 * super_admin. Read-only; every number comes from the database and every
 * report downloads as CSV.
 */
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ report?: string; from?: string; to?: string }>;
}) {
  const session = await requireCapability('viewReports');
  const params = await searchParams;
  const today = toBusinessDate(new Date());
  const key: ReportKey = reportKeySchema.safeParse(params.report).data ?? 'daily-sales';
  const range = reportRangeSchema.safeParse({
    from: params.from ?? addBusinessDays(today, -6),
    to: params.to ?? today,
  });
  const result = range.success ? await loadReport(key, range.data) : null;
  const rangeQuery = range.success ? `&from=${range.data.from}&to=${range.data.to}` : '';
  const loaded = result && !('error' in result) ? result : null;

  return (
    <>
      <PageHeader
        title="Reports"
        breadcrumb={[
          { label: 'Finance' },
          { label: 'Reports', href: '/reports' },
          { label: REPORT_LABELS[key] },
        ]}
        description="Figures are estimates until the definitions are confirmed with the accountant (decision 53). Dates are Asia/Kolkata; every report exports to CSV."
        actions={
          <>
            <form className="flex flex-wrap items-center gap-2" method="get" action="/reports">
              <input type="hidden" name="report" value={key} />
              <Icon name="calendar" size={16} className="text-brand-deep" />
              <label htmlFor="report-from" className="sr-only">
                From
              </label>
              <input
                id="report-from"
                name="from"
                type="date"
                className={toolbarInputClass}
                defaultValue={range.success ? range.data.from : params.from}
              />
              <span className="text-ink-3">–</span>
              <label htmlFor="report-to" className="sr-only">
                To
              </label>
              <input
                id="report-to"
                name="to"
                type="date"
                className={toolbarInputClass}
                defaultValue={range.success ? range.data.to : params.to}
              />
              <button type="submit" className={buttonClass('secondary')}>
                Show
              </button>
            </form>
            {range.success && loaded ? (
              <a
                className={buttonClass('secondary')}
                href={`/reports/csv?report=${key}&from=${range.data.from}&to=${range.data.to}`}
                download
                data-testid="report-csv"
              >
                <Icon name="download" size={16} />
                Export CSV
              </a>
            ) : null}
          </>
        }
      />
      <div className="grid gap-[18px] lg:grid-cols-[280px_minmax(0,1fr)]">
        <ReportsNav active={key} query={rangeQuery} expenses={can(session, 'manageExpenses')} />
        <div className="flex min-w-0 flex-col gap-[18px]">
          {!range.success ? (
            <Alert tone="danger">
              {range.error.issues[0]?.message ?? 'Choose a valid date range.'}
            </Alert>
          ) : !result ? null : 'error' in result ? (
            <Alert tone="danger">{result.error}</Alert>
          ) : (
            <>
              {result.summary?.length ? (
                <div
                  className="grid gap-[18px] sm:grid-cols-2 xl:grid-cols-4"
                  data-testid="report-summary"
                >
                  {result.summary.map((s) => (
                    <Kpi key={s.label} label={s.label} value={cell(s.kind, s.value)} />
                  ))}
                </div>
              ) : null}
              <section className="overflow-hidden rounded-2xl border border-line bg-white">
                <header className="px-[18px] pt-4 pb-3">
                  <h2 className="text-[15px] font-semibold" data-testid="report-title">
                    {REPORT_LABELS[key]} · {formatBusinessDate(range.data.from)} to{' '}
                    {formatBusinessDate(range.data.to)}
                  </h2>
                </header>
                {result.rows.length === 0 ? (
                  <div className="px-4 pb-4">
                    <EmptyState title="Nothing in this range">
                      Choose another date range.
                    </EmptyState>
                  </div>
                ) : (
                  <Table caption={REPORT_LABELS[key]} bare>
                    <thead>
                      <tr>
                        {result.columns.map((c) => (
                          <Th key={c.header} className={numeric(c.kind) ? 'text-right' : undefined}>
                            {c.header}
                          </Th>
                        ))}
                      </tr>
                    </thead>
                    <tbody data-testid="report-rows">
                      {result.rows.map((row, index) => (
                        <tr key={index}>
                          {result.columns.map((c, column) => (
                            <Td
                              key={c.header}
                              className={
                                numeric(c.kind)
                                  ? 'text-right whitespace-nowrap tabular-nums'
                                  : column === 0
                                    ? 'font-semibold whitespace-nowrap'
                                    : c.kind === 'date'
                                      ? 'whitespace-nowrap'
                                      : undefined
                              }
                            >
                              {cell(c.kind, c.get(row))}
                            </Td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                    {result.totals ? (
                      <tfoot
                        className="border-t border-line-2 bg-head font-bold"
                        data-testid="report-totals"
                      >
                        <tr>
                          {result.columns.map((c) => (
                            <Td
                              key={c.header}
                              className={numeric(c.kind) ? 'text-right tabular-nums' : undefined}
                            >
                              {c.kind === 'date' ? 'Total' : cell(c.kind, c.get(result.totals))}
                            </Td>
                          ))}
                        </tr>
                      </tfoot>
                    ) : null}
                  </Table>
                )}
              </section>
              {result.notes?.length ? (
                <Note>
                  <p className="font-semibold">How these numbers are calculated</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {result.notes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                  <p className="mt-1.5 text-ink-2">
                    Prototype definitions (decision 53); confirm with the accountant before relying
                    on them.
                  </p>
                </Note>
              ) : null}
            </>
          )}
        </div>
      </div>
    </>
  );
}
