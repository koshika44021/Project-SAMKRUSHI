import { describe, expect, it } from 'vitest';
import {
  formatBusinessDay,
  formatClock,
  formatCountdown,
  formatDayTimeIst,
  formatPhone,
  formatSlotWindow,
  formatTimeIst,
  initials,
} from './format';

describe('initials', () => {
  it('takes the first letters of the first and last words', () => {
    expect(initials('Ravi Teja')).toBe('RT');
    expect(initials('Anil Kumar Reddy')).toBe('AR');
    expect(initials('  lakshmi  ')).toBe('L');
  });

  it('skips brackets and marks before a word', () => {
    expect(initials('E2E P7 Farmer (DEV)')).toBe('ED');
    expect(initials('"Sowmya" K.')).toBe('SK');
  });

  it('falls back to a question mark', () => {
    expect(initials('')).toBe('?');
    expect(initials('(—)')).toBe('?');
  });
});

describe('formatPhone', () => {
  it('groups Indian mobile numbers and leaves others as given', () => {
    expect(formatPhone('+919876543210')).toBe('+91 98765 43210');
    expect(formatPhone('+14155550100')).toBe('+14155550100');
  });
});

describe('formatBusinessDay', () => {
  it('formats the date itself, whatever the server time zone', () => {
    expect(formatBusinessDay('2026-12-15')).toBe('Tue, 15 Dec');
    expect(formatBusinessDay('2027-01-01')).toBe('Fri, 1 Jan');
  });

  it('returns anything that is not a date as given', () => {
    expect(formatBusinessDay('soon')).toBe('soon');
  });
});

describe('formatSlotWindow', () => {
  it('writes the AM or PM once when both ends share it', () => {
    expect(formatSlotWindow('06:00', '08:00')).toBe('6–8 AM');
    expect(formatSlotWindow('12:00:00', '14:00:00')).toBe('12–2 PM');
  });

  it('writes both when the window crosses noon or midnight', () => {
    expect(formatSlotWindow('11:00', '13:00')).toBe('11 AM–1 PM');
    expect(formatSlotWindow('22:00', '00:00')).toBe('10 PM–12 AM');
  });

  it('shows minutes only when there are some', () => {
    expect(formatSlotWindow('06:30', '08:00')).toBe('6:30–8 AM');
    expect(formatSlotWindow('17:00', '18:45')).toBe('5–6:45 PM');
  });
});

describe('formatDayTimeIst and formatTimeIst', () => {
  it('shows the India day and time of an instant', () => {
    expect(formatDayTimeIst('2026-12-11T14:42:00Z')).toBe('Fri, 11 Dec, 8:12 pm');
    expect(formatDayTimeIst('2026-12-11T18:45:00Z')).toBe('Sat, 12 Dec, 12:15 am');
    expect(formatTimeIst('2026-12-12T00:14:00Z')).toBe('5:44 am');
  });

  it('shows a dash for anything that is not a time', () => {
    expect(formatDayTimeIst('soon')).toBe('—');
    expect(formatTimeIst('')).toBe('—');
  });
});

describe('formatClock', () => {
  it('always shows the minutes', () => {
    expect(formatClock('08:30')).toBe('8:30 AM');
    expect(formatClock('20:00')).toBe('8:00 PM');
    expect(formatClock('00:15')).toBe('12:15 AM');
    expect(formatClock('12:00:00')).toBe('12:00 PM');
  });
});

describe('formatCountdown', () => {
  it('shows minutes and two-digit seconds', () => {
    expect(formatCountdown(42)).toBe('0:42');
    expect(formatCountdown(872)).toBe('14:32');
    expect(formatCountdown(3600)).toBe('60:00');
  });

  it('never goes below zero', () => {
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(-5)).toBe('0:00');
    expect(formatCountdown(9.7)).toBe('0:09');
  });
});
