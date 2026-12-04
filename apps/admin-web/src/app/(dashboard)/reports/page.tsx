import {
  addBusinessDays,
  formatBusinessDate,
  formatInr,
  REPORT_LABELS,
  type ReportKey,
  reportKeySchema,
  reportRangeSchema,
  REPORTS,
  toBusinessDate,
} from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import {
  Alert,
  buttonClass,
  cx,
  EmptyState,
  Field,
  inputClass,
  PageHeader,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { can, requireCapability } from '@/lib/auth/session';
import { type CellKind, displayDate, loadReport } from '@/lib/server/reports';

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
 * Finance reports (WEB_ADMIN §15, ADR-0017 decision 53): finance_admin and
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
  const query = (report: ReportKey) =>
    `/reports?report=${report}${range.success ? `&from=${range.data.from}&to=${range.data.to}` : ''}`;

  return (
    <>
      <PageHeader
        title="Reports"
        description="Sales, costs, refunds, payments, wastage, purchases and customers for a date range (Asia/Kolkata)."
        actions={
          can(session, 'manageExpenses') ? (
            <Link href={'/reports/expenses' as Route} className={buttonClass('secondary')}>
              Expenses
            </Link>
          ) : null
        }
      />
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Reports">
        {REPORTS.map((report) => (
          <Link
            key={report}
            href={query(report) as Route}
            aria-current={report === key ? 'page' : undefined}
            className={cx(
              'rounded-full border px-3 py-1 text-sm',
              report === key
                ? 'border-brand-700 bg-brand-700 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
            )}
          >
            {REPORT_LABELS[report]}
          </Link>
        ))}
      </nav>
      <form className="mb-4 flex flex-wrap items-end gap-3" method="get" action="/reports">
        <input type="hidden" name="report" value={key} />
        <Field label="From" htmlFor="report-from">
          <input
            id="report-from"
            name="from"
            type="date"
            className={inputClass}
            defaultValue={range.success ? range.data.from : params.from}
          />
        </Field>
        <Field label="To" htmlFor="report-to">
          <input
            id="report-to"
            name="to"
            type="date"
            className={inputClass}
            defaultValue={range.success ? range.data.to : params.to}
          />
        </Field>
        <button type="submit" className={buttonClass('primary')}>
          Show
        </button>
        {range.success && result && !('error' in result) ? (
          <a
            className={buttonClass('secondary')}
            href={`/reports/csv?report=${key}&from=${range.data.from}&to=${range.data.to}`}
            download
            data-testid="report-csv"
          >
            Download CSV
          </a>
        ) : null}
      </form>

      {!range.success ? (
        <Alert tone="danger">
          {range.error.issues[0]?.message ?? 'Choose a valid date range.'}
        </Alert>
      ) : !result ? null : 'error' in result ? (
        <Alert tone="danger">{result.error}</Alert>
      ) : (
        <>
          <h2 className="mb-2 text-lg font-semibold" data-testid="report-title">
            {REPORT_LABELS[key]} · {formatBusinessDate(range.data.from)} to{' '}
            {formatBusinessDate(range.data.to)}
          </h2>
          {result.summary?.length ? (
            <dl
              className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
              data-testid="report-summary"
            >
              {result.summary.map((s) => (
                <div key={s.label} className="rounded-lg border border-slate-200 bg-white p-3">
                  <dt className="text-xs text-slate-500">{s.label}</dt>
                  <dd className="text-lg font-semibold tabular-nums">{cell(s.kind, s.value)}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {result.rows.length === 0 ? (
            <EmptyState title="Nothing in this range">Choose another date range.</EmptyState>
          ) : (
            <Table caption={REPORT_LABELS[key]}>
              <thead>
                <tr>
                  {result.columns.map((c) => (
                    <Th key={c.header} className={numeric(c.kind) ? 'text-right' : undefined}>
                      {c.header}
                    </Th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100" data-testid="report-rows">
                {result.rows.map((row, index) => (
                  <tr key={index}>
                    {result.columns.map((c) => (
                      <Td
                        key={c.header}
                        className={numeric(c.kind) ? 'text-right tabular-nums' : undefined}
                      >
                        {cell(c.kind, c.get(row))}
                      </Td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {result.totals ? (
                <tfoot
                  className="border-t-2 border-slate-300 font-semibold"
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
          {result.notes?.length ? (
            <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
              <p className="mb-1 font-medium text-slate-700">How these numbers are calculated</p>
              <ul className="list-disc space-y-1 pl-5">
                {result.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
              <p className="mt-2 text-xs">
                Prototype definitions (decision 53); confirm with the accountant before relying on
                them.
              </p>
            </div>
          ) : null}
        </>
      )}
    </>
  );
}
