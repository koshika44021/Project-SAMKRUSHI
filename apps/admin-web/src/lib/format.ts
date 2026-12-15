import { BUSINESS_TIME_ZONE } from '@samkrushi/shared';

/**
 * Avatar letters: the first letter of the first and last words ("Ravi Teja" → "RT"). Brackets and
 * other marks before a word are skipped, so DEV names such as "E2E Farmer (DEV)" give "ED".
 */
export function initials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .map((part) => part.replace(/^[^\p{L}\p{N}]+/u, ''))
    .filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return letters.map((part) => part?.charAt(0).toUpperCase() ?? '').join('') || '?';
}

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

/** "8:12 pm" (IST). */
export function formatTimeIst(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : TIME.format(date);
}

/** "Fri, 11 Dec, 8:12 pm" (IST). */
export function formatDayTimeIst(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : `${DAY.format(date)}, ${TIME.format(date)}`;
}

/** "18 Nov 2026" (IST). */
export function formatDateIst(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : DATE.format(date);
}

const BUSINESS_DAY = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

/** "2026-12-15" → "Tue, 15 Dec": a business date as it is, without a time zone shift. */
export function formatBusinessDay(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? date : BUSINESS_DAY.format(parsed);
}

/** "06:00" → 6 AM parts; "13:30" → 1:30 PM parts. */
function clockParts(time: string): { label: string; suffix: 'AM' | 'PM' } {
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  const twelve = hour % 12 || 12;
  return {
    label: minute ? `${twelve}:${String(minute).padStart(2, '0')}` : String(twelve),
    suffix: hour >= 12 ? 'PM' : 'AM',
  };
}

/** A delivery window as the designs write it: "6–8 AM", "11 AM–1 PM", "6:30–8 AM". */
export function formatSlotWindow(start: string, end: string): string {
  const from = clockParts(start);
  const to = clockParts(end);
  return from.suffix === to.suffix
    ? `${from.label}–${to.label} ${to.suffix}`
    : `${from.label} ${from.suffix}–${to.label} ${to.suffix}`;
}

/** A time of day with its minutes: "08:30" → "8:30 AM", "20:00" → "8:00 PM". */
export function formatClock(time: string): string {
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'}`;
}

/** Seconds as "m:ss" for countdowns: 42 → "0:42", 872 → "14:32". */
export function formatCountdown(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
