import { describe, expect, it } from 'vitest';
import { csvCell, paiseToDecimal, toCsv } from './csv.ts';
import {
  healthAlerts,
  recordExpenseSchema,
  reportRangeSchema,
  type SystemHealth,
} from './reports.ts';

describe('CSV export', () => {
  it('quotes separators, quotes and line breaks', () => {
    expect(
      toCsv(
        [{ header: 'Name', value: (r: { n: string }) => r.n }],
        [{ n: 'Beans, "fine"\nfresh' }],
      ),
    ).toBe('Name\r\n"Beans, ""fine""\nfresh"\r\n');
  });

  it('neutralises spreadsheet formulas but keeps negative numbers', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('-12.50')).toBe('-12.50');
    expect(csvCell(-1250)).toBe('-1250');
    expect(csvCell(null)).toBe('');
  });

  it('writes paise as rupees with two decimals', () => {
    expect(paiseToDecimal(123450)).toBe('1234.50');
    expect(paiseToDecimal(-5)).toBe('-0.05');
  });
});

describe('report inputs', () => {
  it('needs an ordered range of at most a year', () => {
    expect(reportRangeSchema.safeParse({ from: '2026-12-01', to: '2026-12-04' }).success).toBe(
      true,
    );
    expect(reportRangeSchema.safeParse({ from: '2026-12-05', to: '2026-12-04' }).success).toBe(
      false,
    );
    expect(reportRangeSchema.safeParse({ from: '2025-11-01', to: '2026-12-04' }).success).toBe(
      false,
    );
  });

  it('a negative expense is a correction and needs a note (decision 54)', () => {
    const base = { date: '2026-12-04', category: 'packaging' } as const;
    expect(recordExpenseSchema.safeParse({ ...base, amountPaise: -500 }).success).toBe(false);
    expect(
      recordExpenseSchema.safeParse({ ...base, amountPaise: -500, note: 'duplicate entry' })
        .success,
    ).toBe(true);
    expect(recordExpenseSchema.safeParse({ ...base, amountPaise: 0 }).success).toBe(false);
  });
});

describe('System health alerts', () => {
  it('lists only checks that need attention, critical first', () => {
    const health = {
      generatedAt: '2026-12-04T10:00:00Z',
      checks: [
        { key: 'notifications_failed', count: 2, severity: 'warning' },
        { key: 'job_failures', count: 0, severity: 'ok' },
        { key: 'negative_stock', count: 1, severity: 'critical' },
      ],
      recentJobFailures: [],
      recentNotificationFailures: [],
      notificationsToday: { sent: 0, pending: 0, failed: 2, skipped: 0 },
    } satisfies SystemHealth;
    expect(healthAlerts(health).map((c) => c.key)).toEqual([
      'negative_stock',
      'notifications_failed',
    ]);
  });
});
