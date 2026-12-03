import { addBusinessDays, formatInr } from '@samkrushi/shared';

/**
 * Display formatting only. Money arrives as integer paise and is shown in
 * rupees (whole rupees without decimals, as in the designs); dates are
 * Asia/Kolkata business dates computed by the server.
 */
export function rupees(paise: number): string {
  const text = formatInr(paise);
  return text.endsWith('.00') ? text.slice(0, -3) : text;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function parts(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  return {
    weekday: WEEKDAYS[d.getUTCDay()] ?? '',
    day: String(d.getUTCDate()).padStart(2, '0'),
    month: MONTHS[d.getUTCMonth()] ?? '',
  };
}

/** "Today" / "Tomorrow" / "Thu 03 Dec", relative to the SERVER business date. */
export function dayLabel(date: string, today: string | null): string {
  if (today && date === today) return 'Today';
  if (today && date === addBusinessDays(today, 1)) return 'Tomorrow';
  const p = parts(date);
  return `${p.weekday} ${p.day} ${p.month}`;
}

export function dateParts(date: string) {
  return parts(date);
}

function hour12(hhmm: string): { h: string; m: string; ampm: 'AM' | 'PM' } {
  const [hRaw = '0', m = '00'] = hhmm.split(':');
  const h = Number.parseInt(hRaw, 10);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return { h: String(h12), m, ampm };
}

/** "6–8 AM", "10 AM–12 PM", "6:30–8 AM". */
export function slotShort(startsAt: string, endsAt: string): string {
  const a = hour12(startsAt);
  const b = hour12(endsAt);
  const fmt = (t: ReturnType<typeof hour12>) => (t.m === '00' ? t.h : `${t.h}:${t.m}`);
  return a.ampm === b.ampm
    ? `${fmt(a)}–${fmt(b)} ${b.ampm}`
    : `${fmt(a)} ${a.ampm}–${fmt(b)} ${b.ampm}`;
}

/** "6 AM", "6:30 AM" from "06:00". */
export function clockShort(hhmm: string): string {
  const t = hour12(hhmm);
  return t.m === '00' ? `${t.h} ${t.ampm}` : `${t.h}:${t.m} ${t.ampm}`;
}

/** "6:00 AM – 8:00 AM" (slot sheet). */
export function slotLong(startsAt: string, endsAt: string): string {
  const a = hour12(startsAt);
  const b = hour12(endsAt);
  return `${a.h}:${a.m} ${a.ampm} – ${b.h}:${b.m} ${b.ampm}`;
}

/** Cut-off time as local IST text, e.g. "11 PM". */
export function timeIst(iso: string): string {
  const d = new Date(iso);
  const ist = new Date(d.getTime() + 330 * 60_000);
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const mm = String(ist.getUTCMinutes()).padStart(2, '0');
  const t = hour12(`${hh}:${mm}`);
  return t.m === '00' ? `${t.h} ${t.ampm}` : `${t.h}:${t.m} ${t.ampm}`;
}

/** "1 Dec, 7:42 PM" (IST) from an ISO timestamp (order screens). */
export function dateTimeIst(iso: string): string {
  const ist = new Date(new Date(iso).getTime() + 330 * 60_000);
  const day = ist.getUTCDate();
  const month = MONTHS[ist.getUTCMonth()] ?? '';
  return `${day} ${month}, ${timeIst(iso).replace(/^(\d+) (AM|PM)$/, '$1:00 $2')}`;
}

/** "+91 98765 43210" from E.164. */
export function displayPhone(e164: string | null | undefined): string {
  if (!e164) return '';
  const digits = e164.replace(/^\+91/, '');
  return digits.length === 10 ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}` : e164;
}

/** Initials for the avatar ("Priya Reddy" → "PR"). */
export function initials(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}
