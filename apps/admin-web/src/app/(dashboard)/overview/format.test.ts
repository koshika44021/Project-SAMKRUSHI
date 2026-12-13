import { describe, expect, it } from 'vitest';
import type { RecentUpdate } from '@/lib/server/rpc-schemas';
import { axisStep, formatWeight, greeting, updateHref, updateText } from './format';

const update = (overrides: Partial<RecentUpdate>): RecentUpdate => ({
  id: '00000000-0000-4000-8000-000000000001',
  at: '2026-12-14T05:00:00Z',
  actorName: 'Sravani R.',
  entityType: 'supply_confirmations',
  entityId: '00000000-0000-4000-8000-000000000002',
  action: 'insert',
  label: 'Tomato · Ramesh Goud · 3 Dec',
  ...overrides,
});

describe('greeting', () => {
  it('uses the first name and the IST time of day', () => {
    // 03:00 UTC is 08:30 IST; 08:00 UTC is 13:30 IST; 14:00 UTC is 19:30 IST.
    expect(greeting('Anil Kumar', new Date('2026-12-14T03:00:00Z'))).toBe('Good morning, Anil');
    expect(greeting('Anil Kumar', new Date('2026-12-14T08:00:00Z'))).toBe('Good afternoon, Anil');
    expect(greeting('Anil Kumar', new Date('2026-12-14T14:00:00Z'))).toBe('Good evening, Anil');
    expect(greeting('  ', new Date('2026-12-14T03:00:00Z'))).toBe('Good morning');
  });
});

describe('formatWeight and axisStep', () => {
  it('shows tonnes from 1,000 kg', () => {
    expect(formatWeight(640)).toBe('640 kg');
    expect(formatWeight(2.5)).toBe('2.5 kg');
    expect(formatWeight(3400)).toBe('3.4 t');
    expect(formatWeight(12_400)).toBe('12 t');
  });

  it('picks a round step so three steps cover the largest bar', () => {
    expect(axisStep(0)).toBe(1);
    expect(axisStep(3400)).toBe(1500);
    expect(axisStep(90)).toBe(30);
    expect(axisStep(3) * 3).toBeGreaterThanOrEqual(3);
  });
});

describe('recent updates', () => {
  it('says what changed and links to the record', () => {
    expect(updateText(update({}))).toBe('added supply');
    expect(updateText(update({ entityType: 'suppliers', action: 'update' }))).toBe(
      'changed farmer',
    );
    expect(updateText(update({ entityType: 'new_table', action: 'delete' }))).toBe(
      'removed new table',
    );
    expect(updateHref(update({ entityType: 'suppliers' }))).toBe(
      '/farmers/00000000-0000-4000-8000-000000000002',
    );
    expect(updateHref(update({ entityType: 'support_tickets' }))).toBe(
      '/support?ticket=00000000-0000-4000-8000-000000000002',
    );
    expect(updateHref(update({ entityType: 'orders', action: 'delete' }))).toBeNull();
    expect(updateHref(update({ entityType: 'new_table' }))).toBeNull();
  });
});
