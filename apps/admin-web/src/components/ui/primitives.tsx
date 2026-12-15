import type { Route } from 'next';
import Link from 'next/link';
import type { ComponentProps, ComponentPropsWithoutRef, ReactNode } from 'react';
import { initials } from '@/lib/format';
import { Icon, type IconName } from './icons';

export { initials };

/**
 * Small, dependency-free UI primitives (Tailwind), styled to the admin designs
 * (docs/ui/admin-mockups/style.css; ADR-0018 §2). Server-component safe.
 */

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'dark';
type ButtonSize = 'sm' | 'md' | 'lg';

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-deep',
  secondary: 'border border-line-2 bg-white text-ink hover:bg-surface',
  danger: 'border border-brand-deep/40 bg-white text-brand-deep hover:bg-tint',
  ghost: 'text-brand-deep hover:bg-tint',
  dark: 'bg-ink text-white hover:bg-ink/85',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 rounded-[9px] text-xs',
  md: 'h-10 rounded-[11px] text-[13px]',
  lg: 'h-12 rounded-[13px] text-[15px]',
};

const BUTTON_PADDING: Record<ButtonSize, string> = { sm: 'px-3', md: 'px-4', lg: 'px-5' };

export function buttonClass(
  variant: ButtonVariant = 'primary',
  extra?: string,
  size: ButtonSize = 'md',
): string {
  return cx(
    'inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
    'disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
    BUTTON_SIZES[size],
    variant === 'ghost' ? 'px-2' : BUTTON_PADDING[size],
    BUTTON_STYLES[variant],
    extra,
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ComponentPropsWithoutRef<'button'> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button type="button" className={buttonClass(variant, className, size)} {...props} />;
}

export const inputClass =
  'block min-h-[42px] w-full rounded-[11px] border border-line-2 bg-white px-3 py-2 text-[13.5px] text-ink ' +
  'placeholder:text-ink-3 focus:border-brand focus:ring-4 focus:ring-brand/15 focus:outline-none ' +
  'aria-invalid:border-brand-deep disabled:bg-surface disabled:text-ink-3';

/**
 * Input with the design's leading icon (`.input` with an icon) and an optional control at the end,
 * such as the show-password button. Takes every input prop, `ref` included (react-hook-form).
 */
export function IconInput({
  icon,
  end,
  className,
  ...props
}: ComponentProps<'input'> & { icon: IconName; end?: ReactNode }) {
  return (
    <div className="relative">
      <Icon
        name={icon}
        size={16}
        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink/50"
      />
      <input className={cx(inputClass, 'pl-9', end ? 'pr-11' : undefined, className)} {...props} />
      {end ? <div className="absolute inset-y-0 right-1.5 flex items-center">{end}</div> : null}
    </div>
  );
}

/** A form in one card, split into sections (design `.fsec`). Put form-level alerts above it. */
export function FormCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('overflow-hidden rounded-2xl border border-line bg-white', className)}>
      {children}
    </div>
  );
}

/** One `.fsec` section: a 14 px title, a short description and the fields. */
export function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-line px-[22px] py-5 first:border-t-0">
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      {description ? <p className="mt-0.5 text-xs text-ink-2">{description}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Two columns of fields (design `.fgrid`). */
export const formGridClass = 'grid gap-x-[18px] gap-y-4 sm:grid-cols-2';

/** The buttons at the foot of a FormCard (design `.df`). */
export function FormActions({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line bg-head px-[22px] py-4">
      {children}
    </div>
  );
}

/** Compact search field and selects in a Toolbar (design `.field` and `.sel`, 38 px). */
export const toolbarInputClass =
  'h-[38px] rounded-[10px] border border-line-2 bg-white px-3 text-[13px] text-ink ' +
  'placeholder:text-ink-3 focus:border-brand focus:ring-4 focus:ring-brand/15 focus:outline-none';

export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string | undefined;
  hint?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-xs font-medium text-ink-2">
        {label}
        {required ? <span className="text-brand-deep"> *</span> : null}
      </label>
      {children}
      {hint && !error ? <p className="text-[11.5px] text-ink-3">{hint}</p> : null}
      {error ? (
        <p
          id={`${htmlFor}-error`}
          role="alert"
          className="text-[11.5px] font-medium text-brand-deep"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'active';

/** Design pills: success = ok, warning = warn, danger = dk, neutral = mute, info = out, active = go. */
const PILL_STYLES: Record<Tone, string> = {
  neutral: 'bg-surface text-ink-2',
  success: 'bg-tint-2 text-brand-deep',
  warning: 'border border-brand-deep/45 bg-white text-brand-deep',
  danger: 'bg-ink text-white',
  info: 'border border-line-2 bg-white text-ink',
  active: 'bg-brand text-white',
};

export function Badge({
  tone = 'neutral',
  dot = true,
  children,
}: {
  tone?: Tone;
  /** The status dot the design shows before the text; off for counts. */
  dot?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={cx(
        'inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-semibold whitespace-nowrap',
        PILL_STYLES[tone],
      )}
    >
      {dot ? <i aria-hidden="true" className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

const ALERT_STYLES: Record<Tone, string> = {
  neutral: 'bg-surface',
  info: 'bg-tint',
  success: 'bg-tint',
  active: 'bg-tint',
  warning: 'border border-brand-deep/30 bg-tint',
  danger: 'border border-brand-deep/45 bg-white',
};

const ALERT_ICONS: Record<Tone, IconName> = {
  neutral: 'info',
  info: 'info',
  success: 'check',
  active: 'info',
  warning: 'alert',
  danger: 'alert',
};

/** The design's note: tinted panel with an icon. Danger is outlined so it stands out. */
export function Alert({
  tone = 'info',
  title,
  children,
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cx(
        'flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-[12.5px] leading-[18px] text-ink',
        ALERT_STYLES[tone],
      )}
    >
      <Icon name={ALERT_ICONS[tone]} size={17} className="mt-px text-brand-deep" />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? (
          <div className={title ? 'mt-0.5 text-ink-2' : undefined}>{children}</div>
        ) : null}
      </div>
    </div>
  );
}

/** Short design note (info icon, tinted). */
export function Note({ icon = 'info', children }: { icon?: IconName; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl bg-tint px-3.5 py-3 text-[12.5px] leading-[18px] text-ink">
      <Icon name={icon} size={17} className="mt-px text-brand-deep" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function Card({
  title,
  description,
  actions,
  children,
  className,
  flush = false,
  testId,
}: {
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  /** No body padding: for tables and lists that run edge to edge. */
  flush?: boolean;
  testId?: string | undefined;
}) {
  const hasHeader = Boolean(title || actions);
  return (
    <section
      className={cx(
        'rounded-2xl border border-line bg-white',
        flush && 'overflow-hidden',
        className,
      )}
      data-testid={testId}
    >
      {hasHeader ? (
        <header className="flex flex-wrap items-start justify-between gap-3 px-[18px] pt-4">
          {/* Grows from zero, so a long description doesn't push the actions to a new line. */}
          <div className="min-w-[min(100%,14rem)] flex-1 basis-0">
            {title ? <h2 className="text-[15px] font-semibold text-ink">{title}</h2> : null}
            {description ? <div className="mt-0.5 text-xs text-ink-2">{description}</div> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className={flush ? (hasHeader ? 'mt-3' : undefined) : 'px-[18px] py-4'}>{children}</div>
    </section>
  );
}

export function PageHeader({
  title,
  breadcrumb,
  description,
  actions,
}: {
  title: string;
  breadcrumb?: { label: string; href?: string }[];
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-[18px] flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {breadcrumb?.length ? (
          <nav
            aria-label="Breadcrumb"
            className="mb-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-3"
          >
            {breadcrumb.map((item, index) => (
              <span key={item.label} className="flex items-center gap-1.5">
                {index > 0 ? <Icon name="chevronRight" size={12} /> : null}
                {item.href ? (
                  <a className="hover:text-ink-2 hover:underline" href={item.href}>
                    {item.label}
                  </a>
                ) : (
                  <span
                    className={
                      index === breadcrumb.length - 1 ? 'font-medium text-ink-2' : undefined
                    }
                  >
                    {item.label}
                  </span>
                )}
              </span>
            ))}
          </nav>
        ) : null}
        <h1 className="text-2xl font-bold tracking-[-0.4px] text-ink">{title}</h1>
        {description ? <p className="mt-0.5 text-[13px] text-ink-2">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line-2 bg-white p-8 text-center">
      <p className="text-sm font-semibold text-ink">{title}</p>
      {children ? <div className="mt-1.5 text-[12.5px] text-ink-2">{children}</div> : null}
    </div>
  );
}

export function Table({
  children,
  caption,
  bare = false,
}: {
  children: ReactNode;
  caption?: string;
  /** Inside a flush Card: no own border or radius. */
  bare?: boolean;
}) {
  return (
    <div className={cx('overflow-x-auto', !bare && 'rounded-2xl border border-line bg-white')}>
      <table className="min-w-full border-collapse text-[13px] [&_tbody_tr:last-child_td]:border-b-0">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        {children}
      </table>
    </div>
  );
}

export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <th
      scope="col"
      className={cx(
        'border-b border-line bg-head px-4 py-[11px] text-left text-[11px] font-semibold tracking-[0.6px] whitespace-nowrap text-ink-3 uppercase',
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <td className={cx('border-b border-line px-4 py-3 align-middle text-ink', className)}>
      {children}
    </td>
  );
}

// Colours live in the two variants: a class list holding both bg-white and bg-ink is decided by
// stylesheet order, not class order, which hid the current page number.
const PAGER_SHAPE =
  'inline-flex h-[30px] min-w-[30px] items-center justify-center rounded-lg border px-2 font-medium';
const PAGER_BUTTON = `${PAGER_SHAPE} border-line bg-white text-ink hover:bg-surface`;
const PAGER_CURRENT = `${PAGER_SHAPE} border-ink bg-ink text-white`;

/** Up to five page numbers around the current page. */
function pageWindow(page: number, totalPages: number): number[] {
  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
  const end = Math.min(totalPages, start + 4);
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

export function Pagination({
  page,
  totalPages,
  totalItems,
  hrefFor,
  inCard = false,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  hrefFor: (page: number) => string;
  /** Pager row at the foot of a flush Card (design `.pager`). */
  inCard?: boolean;
}) {
  if (totalItems === 0) return null;
  const pages = Math.max(totalPages, 1);
  return (
    <nav
      aria-label="Pagination"
      className={cx(
        'flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-ink-2',
        inCard ? 'border-t border-line px-4 py-3' : 'mt-3',
      )}
    >
      <span>
        Page {page} of {pages} · {totalItems} total
      </span>
      <span className="flex items-center gap-1.5">
        {page > 1 ? (
          <a className={PAGER_BUTTON} href={hrefFor(page - 1)}>
            Previous
          </a>
        ) : null}
        {pages > 1
          ? pageWindow(page, pages).map((number) =>
              number === page ? (
                <span key={number} aria-current="page" className={PAGER_CURRENT}>
                  {number}
                </span>
              ) : (
                <a key={number} className={PAGER_BUTTON} href={hrefFor(number)}>
                  {number}
                </a>
              ),
            )
          : null}
        {page < totalPages ? (
          <a className={PAGER_BUTTON} href={hrefFor(page + 1)}>
            Next
          </a>
        ) : null}
      </span>
    </nav>
  );
}

export type TabItem = {
  href: string;
  label: string;
  active?: boolean | undefined;
  count?: number | string | undefined;
  testId?: string | undefined;
};

/** Underlined tabs (design `.tabs`); each tab is a link, so sub-pages keep their routes. */
export function Tabs({
  items,
  label = 'Sections',
  className,
  inCard = false,
}: {
  items: TabItem[];
  label?: string;
  className?: string;
  /** Tabs across the top of a flush Card (status filters), as in the list designs. */
  inCard?: boolean;
}) {
  return (
    <nav
      aria-label={label}
      className={cx(
        'flex gap-1 overflow-x-auto border-b border-line',
        inCard ? 'px-3' : 'mb-[18px]',
        className,
      )}
    >
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href as Route}
          aria-current={item.active ? 'page' : undefined}
          data-testid={item.testId}
          className={cx(
            'relative flex items-center gap-1.5 px-3.5 py-2.5 text-[13px] whitespace-nowrap',
            item.active
              ? 'font-semibold text-ink after:absolute after:inset-x-2.5 after:-bottom-px after:h-[2.5px] after:rounded-sm after:bg-brand'
              : 'font-medium text-ink-2 hover:text-ink',
          )}
        >
          {item.label}
          {item.count !== undefined ? (
            <em className="rounded-lg bg-surface px-1.5 text-[11px] text-ink-2 not-italic">
              {item.count}
            </em>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}

/** Segmented control (design `.seg`), link based. */
export function Segmented({
  items,
  label,
}: {
  items: { href: string; label: string; active?: boolean | undefined }[];
  label: string;
}) {
  return (
    <nav aria-label={label} className="inline-flex gap-0.5 rounded-[11px] bg-surface p-[3px]">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href as Route}
          aria-current={item.active ? 'page' : undefined}
          className={cx(
            'rounded-lg px-3 py-1.5 text-[12.5px]',
            item.active
              ? 'bg-white font-semibold text-ink shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
              : 'font-medium text-ink-2 hover:text-ink',
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

/** KPI card (design `.kpi`). */
export function Kpi({
  label,
  value,
  unit,
  note,
  icon,
  testId,
}: {
  label: string;
  value: ReactNode;
  unit?: string | undefined;
  note?: ReactNode;
  icon?: IconName | undefined;
  testId?: string | undefined;
}) {
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-white px-[18px] py-4">
      <div className="flex items-center justify-between gap-2 text-[12.5px] font-medium text-ink-2">
        <span>{label}</span>
        {icon ? (
          <span className="flex size-[34px] items-center justify-center rounded-[10px] bg-tint text-brand-deep">
            <Icon name={icon} size={17} />
          </span>
        ) : null}
      </div>
      <div
        className="text-[28px] leading-8 font-bold tracking-[-0.6px] text-ink"
        data-testid={testId}
      >
        {value}
        {unit ? (
          <small className="ml-1 text-[13px] font-medium tracking-normal text-ink-2">{unit}</small>
        ) : null}
      </div>
      {note ? <div className="flex items-center gap-1.5 text-xs text-ink-2">{note}</div> : null}
    </div>
  );
}

/** Filter and search row above a table (design `.tbar`). */
export function Toolbar({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2.5 border-b border-line px-4 py-3.5">
      {children}
    </div>
  );
}

type AvatarTone = 'orange' | 'light' | 'dark';

const AVATAR_TONES: Record<AvatarTone, string> = {
  orange: 'bg-brand text-white',
  light: 'bg-tint-2 text-brand-deep',
  dark: 'bg-ink text-white',
};

export function Avatar({
  name,
  tone = 'orange',
  size = 'md',
}: {
  name: string;
  tone?: AvatarTone;
  size?: 'sm' | 'md';
}) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'flex shrink-0 items-center justify-center rounded-full font-semibold',
        size === 'sm' ? 'size-[30px] text-[11.5px]' : 'size-9 text-[13px]',
        AVATAR_TONES[tone],
      )}
    >
      {initials(name)}
    </span>
  );
}

/** Avatar, name and a second line (design `.who`). */
export function Who({
  name,
  sub,
  tone = 'light',
}: {
  name: ReactNode;
  sub?: ReactNode;
  tone?: AvatarTone;
}) {
  return (
    <span className="flex items-center gap-2.5">
      {typeof name === 'string' ? <Avatar name={name} tone={tone} size="sm" /> : null}
      <span className="min-w-0">
        <b className="block text-[13px] font-semibold">{name}</b>
        {sub ? <small className="block text-[11.5px] text-ink-3">{sub}</small> : null}
      </span>
    </span>
  );
}

/**
 * Thin progress bar (design `.bar`). The fill is an SVG width attribute, not a `style` width: the
 * production CSP (`style-src` with a nonce) blocks style attributes, so a styled fill showed full.
 * `light` is the white bar on the orange rider header.
 */
export function ProgressBar({
  value,
  label,
  tone = 'brand',
}: {
  value: number;
  label: string;
  tone?: 'brand' | 'light';
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className={cx(
        'h-1.5 overflow-hidden rounded-md',
        tone === 'light' ? 'bg-white/30' : 'bg-surface',
      )}
    >
      <svg aria-hidden="true" focusable="false" className="block size-full">
        {pct > 0 ? (
          <rect
            width={`${pct}%`}
            height="100%"
            rx={3}
            className={tone === 'light' ? 'fill-white' : 'fill-brand'}
          />
        ) : null}
      </svg>
    </div>
  );
}

/** Explicit actor + timestamp display (WEB_ADMIN §4: show actor and timestamps). */
export function formatDateTimeIst(value: string | null | undefined): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}
