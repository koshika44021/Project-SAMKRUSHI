import { reportKeySchema, reportRangeSchema, toCsv } from '@samkrushi/shared';
import { NextResponse } from 'next/server';
import { can, getStaffSession } from '@/lib/auth/session';
import { csvValue, loadReport } from '@/lib/server/reports';

/**
 * GET /reports/csv?report=&from=&to= — the report as a CSV download
 * (finance_admin, super_admin). Same data and columns as the page; money in
 * rupees with two decimals. Never cached.
 */
export async function GET(request: Request) {
  const session = await getStaffSession();
  if (!session || !can(session, 'viewReports')) {
    return new NextResponse('Forbidden', { status: 403 });
  }
  const params = new URL(request.url).searchParams;
  const key = reportKeySchema.safeParse(params.get('report'));
  const range = reportRangeSchema.safeParse({ from: params.get('from'), to: params.get('to') });
  if (!key.success || !range.success) return new NextResponse('Bad request', { status: 400 });

  const table = await loadReport(key.data, range.data);
  if ('error' in table) return new NextResponse(table.error, { status: 502 });
  const columns = table.columns.map((c) => ({
    header: c.header,
    value: (row: unknown) => csvValue(c.kind, c.get(row)),
  }));
  const rows = table.totals ? [...table.rows, table.totals] : table.rows;
  return new NextResponse(toCsv(columns, rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="samkrushi-${key.data}-${range.data.from}-to-${range.data.to}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
