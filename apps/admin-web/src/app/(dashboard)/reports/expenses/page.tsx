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
  PageHeader,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ExpenseForm } from './expense-form';

export const metadata: Metadata = { title: 'Expenses' };

const DAYS = 30;

/**
 * Operating expenses (decision 54): daily totals by category, append-only.
 * A mistake is fixed with a negative correction and a note. Used by the
 * daily sales report's estimated contribution.
 */
export default async function ExpensesPage() {
  await requireCapability('manageExpenses');
  const today = toBusinessDate(new Date());
  const from = addBusinessDays(today, -(DAYS - 1));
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
  for (const r of rows) {
    const c = r.category as ExpenseCategory;
    totals.set(c, (totals.get(c) ?? 0) + Number(r.amount_paise));
  }

  return (
    <>
      <PageHeader
        title="Expenses"
        breadcrumb={[{ label: 'Reports', href: '/reports' }, { label: 'Expenses' }]}
        description="Daily totals by category. Entries can't be edited: record a negative correction with a note."
      />
      <Card title="Record an expense">
        <ExpenseForm today={today} />
      </Card>
      <h2 className="mt-6 mb-2 text-lg font-semibold">
        Last {DAYS} days ({formatBusinessDate(from)} to {formatBusinessDate(today)})
      </h2>
      <dl className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-5" data-testid="expense-totals">
        {EXPENSE_CATEGORIES.map((c) => (
          <div key={c} className="rounded-lg border border-slate-200 bg-white p-3">
            <dt className="text-xs text-slate-500">{EXPENSE_CATEGORY_LABELS[c]}</dt>
            <dd className="text-lg font-semibold tabular-nums">{formatInr(totals.get(c) ?? 0)}</dd>
          </div>
        ))}
      </dl>
      {error ? (
        <Alert tone="danger">Expenses could not be loaded. Reload the page.</Alert>
      ) : !rows.length ? (
        <EmptyState title="No expenses recorded">Expenses you record appear here.</EmptyState>
      ) : (
        <Table caption="Recorded expenses">
          <thead>
            <tr>
              <Th>Date</Th>
              <Th>Category</Th>
              <Th className="text-right">Amount</Th>
              <Th>Note</Th>
              <Th>Recorded</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100" data-testid="expense-rows">
            {rows.map((r) => (
              <tr key={r.id}>
                <Td>{formatBusinessDate(r.expense_date)}</Td>
                <Td>{EXPENSE_CATEGORY_LABELS[r.category as ExpenseCategory]}</Td>
                <Td
                  className={`text-right tabular-nums ${Number(r.amount_paise) < 0 ? 'text-red-700' : ''}`}
                >
                  {formatInr(Number(r.amount_paise))}
                </Td>
                <Td>{r.note ?? ''}</Td>
                <Td>{formatDateTimeIst(r.created_at)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
