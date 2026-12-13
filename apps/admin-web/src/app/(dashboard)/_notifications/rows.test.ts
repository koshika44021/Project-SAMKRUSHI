import { describe, expect, it } from 'vitest';
import type { Attention } from '@/lib/server/rpc-schemas';
import { countFor, HEALTH_ROW_KEY, timeAgo, toRows } from './rows';

const AS_OF = '2026-12-14T06:00:00.123456+00:00';
const ID = '00000000-0000-4000-8000-000000000001';
const ORDER = '00000000-0000-4000-8000-000000000002';

function attention(overrides: Partial<Attention> = {}): Attention {
  return {
    asOf: AS_OF,
    seenAt: null,
    counts: {},
    unread: 0,
    items: [],
    health: null,
    ...overrides,
  };
}

describe('timeAgo', () => {
  it('gives the age when the list was read', () => {
    expect(timeAgo('2026-12-14T05:59:40Z', AS_OF)).toBe('now');
    expect(timeAgo('2026-12-14T05:56:00Z', AS_OF)).toBe('4 min');
    expect(timeAgo('2026-12-14T03:30:00Z', AS_OF)).toBe('2 h');
    expect(timeAgo('2026-12-11T06:00:00Z', AS_OF)).toBe('3 d');
  });

  it('treats items from the future as new and bad dates as unknown', () => {
    expect(timeAgo('2026-12-14T06:05:00Z', AS_OF)).toBe('now');
    expect(timeAgo('not a date', AS_OF)).toBe('');
  });
});

describe('toRows', () => {
  it('links each kind to the place where staff act', () => {
    const at = '2026-12-14T05:50:00Z';
    const base = { title: null, detail: null, orderId: null, at, unread: false };
    const rows = toRows(
      attention({
        items: [
          { ...base, kind: 'support_ticket', id: ID, title: 'SAM-TKT-000001', detail: 'other' },
          {
            ...base,
            kind: 'cancellation_request',
            id: ID,
            title: 'SK-1',
            orderId: ORDER,
            detail: 'changed_mind',
          },
          { ...base, kind: 'deletion_request', id: ID, detail: 'processing' },
          { ...base, kind: 'payment_exception', id: ID, detail: 'invalid_event' },
          { ...base, kind: 'operations_exception', id: ID, title: 'Tomato', unread: true },
        ],
      }),
    );
    expect(rows.map((row) => row.href)).toEqual([
      `/support?ticket=${ID}`,
      `/orders/${ORDER}`,
      '/account-deletions',
      '/payment-exceptions',
      '/exceptions',
    ]);
    expect(rows[0]?.title).toBe('Support chat · SAM-TKT-000001');
    expect(rows[2]?.detail).toContain('Finish it');
    expect(rows[3]?.title).toBe('Payment exception');
    expect(rows[4]).toMatchObject({ title: 'Operations exception · Tomato', unread: true });
    expect(rows.every((row) => row.when === '10 min')).toBe(true);
  });

  it('shows the failing health checks as one row first, worst check named', () => {
    const rows = toRows(
      attention({
        health: [
          { key: 'job_failures', severity: 'warning', count: 2, unread: false },
          { key: 'payments_stuck', severity: 'critical', count: 1, unread: true },
          { key: 'a_new_check', severity: 'warning', count: 5, unread: false },
        ],
        items: [
          {
            kind: 'payment_exception',
            id: ID,
            title: 'SK-2',
            detail: null,
            orderId: null,
            at: AS_OF,
            unread: false,
          },
        ],
      }),
    );
    expect(rows[0]).toMatchObject({
      key: HEALTH_ROW_KEY,
      href: '/system-health',
      title: 'System health · 3 checks',
      severity: 'critical',
      unread: true,
      when: null,
    });
    expect(rows[0]?.detail).toBe('Orders awaiting payment past their hold: 1 · 2 more');
    expect(rows[1]?.title).toBe('Payment exception · SK-2');
  });

  it('has no health row when every check is OK or the role has no System health', () => {
    expect(toRows(attention({ health: [] }))).toEqual([]);
    expect(toRows(attention({ health: null }))).toEqual([]);
  });
});

describe('countFor', () => {
  it('reads the sidebar counts', () => {
    const data = attention({
      counts: { support_ticket: 5 },
      health: [{ key: 'job_failures', severity: 'warning', count: 2, unread: false }],
    });
    expect(countFor(data, 'support_ticket')).toBe(5);
    expect(countFor(data, 'operations_exception')).toBe(0);
    expect(countFor(data, HEALTH_ROW_KEY)).toBe(1);
    expect(countFor(null, 'support_ticket')).toBe(0);
  });
});
