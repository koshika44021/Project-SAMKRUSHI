import {
  addBusinessDays,
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  type ExpenseCategory,
  formatBusinessDate,
  formatInr,
  toBusinessDate,
} from '@samkrushi/shared';
import type { Metadata } from 'next';
import {
  Alert,
  Card,
  EmptyState,
  formatDateTimeIst,
  Kpi,
  PageHeader,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ReportsNav } from '../reports-nav';
import { ExpenseForm } from './expense-form';

export const metadata: Metadata = { title: 'Expenses' };

const DAYS = 30;

/**
 * Operating expenses (decision 54; m2 design 25): daily totals by category, append-only.
 * A mistake is fixed with a negative correction and a note. Used by the
 * daily sales report's estimated contribution.
 */
export default async function ExpensesPage() {
  await requireCapability('manageExpenses');
  const today = toBusinessDate(new Date());
  const from = addBusinessDays(today, -(DAYS - 1));
  const weekFrom = addBusinessDays(today, -6);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('operating_expenses')
    .select('id, expense_date, category, amount_paise, note, created_at')
    .gte('expense_date', from)
    .order('expense_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(500);
  const rows = data ?? [];
  const totals = new Map<ExpenseCategory, number>();
  let todayTotal = 0;
  let todayEntries = 0;
  let weekTotal = 0;
  let allTotal = 0;
  for (const r of rows) {
    const c = r.category as ExpenseCategory;
    const amount = Number(r.amount_paise);
    totals.set(c, (totals.get(c) ?? 0) + amount);
    allTotal += amount;
    if (r.expense_date >= weekFrom) weekTotal += amount;
    if (r.expense_date === today) {
      todayTotal += amount;
      todayEntries += 1;
    }
  }
  const top = EXPENSE_CATEGORIES.filter((c) => (totals.get(c) ?? 0) !== 0).sort(
    (a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0),
  )[0];

  return (
    <>
      <PageHeader
        title="Reports"
        breadcrumb={[
          { label: 'Finance' },
          { label: 'Reports', href: '/reports' },
          { label: 'Expenses' },
        ]}
        description="Daily operating costs. They feed estimated contribution in Daily sales. Entries can't be edited: record a negative correction with a note."
      />
      <div className="grid gap-[18px] lg:grid-cols-[280px_minmax(0,1fr)]">
        <ReportsNav active="expenses" expenses />
        <div className="flex min-w-0 flex-col gap-[18px]">
          <div
            className="grid gap-[18px] sm:grid-cols-2 xl:grid-cols-4"
            data-testid="expense-totals"
          >
            <Kpi
              label="Today"
              icon="banknote"
              value={formatInr(todayTotal)}
              note={`${todayEntries} ${todayEntries === 1 ? 'entry' : 'entries'}`}
            />
            <Kpi
              label="Last 7 days"
              icon="calendar"
              value={formatInr(weekTotal)}
              note={`${formatBusinessDate(weekFrom)} to today`}
            />
            <Kpi
              label={`Last ${DAYS} days`}
              icon="chart"
              value={formatInr(allTotal)}
              note={`From ${formatBusinessDate(from)}`}
            />
            <Kpi
              label="Largest category"
              icon="layers"
              value={top ? EXPENSE_CATEGORY_LABELS[top] : '—'}
              note={top ? `${formatInr(totals.get(top) ?? 0)} in ${DAYS} days` : 'Nothing yet'}
            />
          </div>
          <Card title="Record an expense">
            <ExpenseForm today={today} />
          </Card>
          <section className="overflow-hidden rounded-2xl border border-line bg-white">
            <header className="px-[18px] pt-4 pb-3">
              <h2 className="text-[15px] font-semibold">Last {DAYS} days</h2>
              <p className="mt-0.5 text-xs text-ink-2">
                {formatBusinessDate(from)} to {formatBusinessDate(today)} · {rows.length}{' '}
                {rows.length === 1 ? 'entry' : 'entries'}
              </p>
            </header>
            {error ? (
              <div className="px-4 pb-4">
                <Alert tone="danger">Expenses could not be loaded. Reload the page.</Alert>
              </div>
            ) : !rows.length ? (
              <div className="px-4 pb-4">
                <EmptyState title="No expenses recorded">
                  Expenses you record appear here.
                </EmptyState>
              </div>
            ) : (
              <Table caption="Recorded expenses" bare>
                <thead>
                  <tr>
                    <Th>Date</Th>
                    <Th>Category</Th>
                    <Th>Description</Th>
                    <Th className="text-right">Amount</Th>
                    <Th>Recorded</Th>
                  </tr>
                </thead>
                <tbody data-testid="expense-rows">
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <Td className="font-semibold whitespace-nowrap">
                        {formatBusinessDate(r.expense_date)}
                      </Td>
                      <Td>
                        <span className="inline-flex h-6 items-center rounded-full bg-surface px-2.5 text-[11.5px] font-semibold text-ink-2">
                          {EXPENSE_CATEGORY_LABELS[r.category as ExpenseCategory]}
                        </span>
                      </Td>
                      <Td>{r.note ?? ''}</Td>
                      <Td
                        className={`text-right font-semibold tabular-nums ${Number(r.amount_paise) < 0 ? 'text-brand-deep' : ''}`}
                      >
                        {formatInr(Number(r.amount_paise))}
                      </Td>
                      <Td className="text-ink-2">{formatDateTimeIst(r.created_at)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
