import {
  clockShort,
  dayLabel,
  displayPhone,
  initials,
  rupees,
  slotLong,
  slotShort,
  timeIst,
} from './format';

describe('format', () => {
  it('shows whole rupees without decimals and keeps paise otherwise', () => {
    expect(rupees(2400)).toBe('₹24');
    expect(rupees(2450)).toBe('₹24.50');
    expect(rupees(1234500)).toBe('₹12,345');
  });

  it('labels days relative to the server business date', () => {
    expect(dayLabel('2026-12-01', '2026-12-01')).toBe('Today');
    expect(dayLabel('2026-12-02', '2026-12-01')).toBe('Tomorrow');
    expect(dayLabel('2026-12-03', '2026-12-01')).toBe('Thu 03 Dec');
    expect(dayLabel('2026-12-03', null)).toBe('Thu 03 Dec');
  });

  it('formats slot windows like the designs', () => {
    expect(slotShort('06:00', '08:00')).toBe('6–8 AM');
    expect(slotShort('10:00', '12:00')).toBe('10 AM–12 PM');
    expect(slotShort('06:30', '08:00')).toBe('6:30–8 AM');
    expect(slotLong('06:00', '08:00')).toBe('6:00 AM – 8:00 AM');
    expect(clockShort('06:00')).toBe('6 AM');
    expect(clockShort('18:30')).toBe('6:30 PM');
  });

  it('shows cut-offs in IST', () => {
    expect(timeIst('2026-12-01T17:30:00Z')).toBe('11 PM');
  });

  it('formats phones and initials', () => {
    expect(displayPhone('+919876543210')).toBe('+91 98765 43210');
    expect(displayPhone(null)).toBe('');
    expect(initials('Priya Reddy')).toBe('PR');
    expect(initials('  ')).toBe('');
  });
});
