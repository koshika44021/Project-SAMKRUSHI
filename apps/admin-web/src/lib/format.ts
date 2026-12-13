import { BUSINESS_TIME_ZONE } from '@samkrushi/shared';

/** "+919876543210" → "+91 98765 43210" (Indian mobile numbers); other numbers stay as given. */
export function formatPhone(e164: string): string {
  const india = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return india ? `+91 ${india[1]} ${india[2]}` : e164;
}

const DAY = new Intl.DateTimeFormat('en-IN', {
  timeZone: BUSINESS_TIME_ZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const DATE = new Intl.DateTimeFormat('en-IN', {
  timeZone: BUSINESS_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const TIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: BUSINESS_TIME_ZONE,
  hour: 'numeric',
  minute: '2-digit',
});

/** IST calendar day of an instant, for comparing days. */
const dayKey = (value: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TIME_ZONE }).format(value);

/** "Today, 8:41 PM" for today (IST), otherwise "Mon, 7 Dec". */
export function formatDayIst(value: string, now: Date): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return dayKey(date) === dayKey(now) ? `Today, ${TIME.format(date)}` : DAY.format(date);
}

/** "18 Nov 2026" (IST). */
export function formatDateIst(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : DATE.format(date);
}
