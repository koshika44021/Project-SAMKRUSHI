import type { ReactNode } from 'react';
import { Icon } from './icons';
import { cx } from './primitives';

/**
 * Small marks from the m2 admin designs (`sw`, `rd`, `cb`, `pchip`, `setrow`).
 * The switch, radio and checkbox are pictures only: put them inside a button
 * or label that carries the role and state.
 */
export function SwitchMark({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-flex h-6 w-10 shrink-0 items-center rounded-full p-[3px]',
        on ? 'justify-end bg-brand' : 'justify-start bg-ink/18',
      )}
    >
      <i className="size-[18px] rounded-full bg-white" />
    </span>
  );
}

export function RadioMark({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-block size-[18px] shrink-0 rounded-full bg-white',
        on ? 'border-[6px] border-brand' : 'border-2 border-ink/25',
      )}
    />
  );
}

export function CheckMark({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border-2',
        on ? 'border-brand bg-brand text-white' : 'border-ink/25 bg-white',
      )}
    >
      {on ? <Icon name="check" size={12} strokeWidth={3.2} /> : null}
    </span>
  );
}

/** "3-day pack · 4" (design `pchip`). */
export function PackChip({ name, count }: { name: string; count?: number | undefined }) {
  return (
    <span className="inline-flex h-6 items-center gap-[5px] rounded-full border border-brand/30 bg-tint px-[9px] text-[11.5px] font-semibold whitespace-nowrap text-brand-deep">
      <Icon name="package" size={12} strokeWidth={2.2} />
      {count === undefined ? name : `${name} · ${count}`}
    </span>
  );
}

/** A settings row (design `setrow`): title and help on the left, the value and an action right. */
export function SettingRow({
  title,
  help,
  value,
  action,
  testId,
}: {
  title: ReactNode;
  help: ReactNode;
  value: ReactNode;
  action?: ReactNode;
  testId?: string;
}) {
  return (
    <div
      className="flex items-center gap-3.5 border-t border-line px-[18px] py-3.5"
      data-testid={testId}
    >
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-semibold text-ink">{title}</p>
        <p className="text-xs text-ink-2">{help}</p>
      </div>
      <div className="flex min-w-[170px] justify-end text-right text-[13.5px] font-semibold text-ink">
        {value}
      </div>
      <div className="flex w-8 shrink-0 justify-end">{action}</div>
    </div>
  );
}
