import { formatBusinessDate } from '@samkrushi/shared';
import { Icon } from '@/components/ui/icons';
import { Alert, buttonClass, toolbarInputClass } from '@/components/ui/primitives';

/**
 * GET form for choosing the business/procurement date. Warns when the
 * selected date differs from the server's current business date (master §13.12).
 */
export function BusinessDatePicker({
  selected,
  today,
  extraParams = {},
}: {
  selected: string;
  today: string;
  extraParams?: Record<string, string | undefined>;
}) {
  return (
    <div className="mb-[18px] space-y-2">
      <form method="get" className="flex flex-wrap items-center gap-2.5">
        {Object.entries(extraParams).map(([key, value]) =>
          value ? <input key={key} type="hidden" name={key} value={value} /> : null,
        )}
        <label
          htmlFor="date"
          className="flex items-center gap-2 text-[12.5px] font-medium text-ink-2"
        >
          <Icon name="calendar" size={16} className="text-brand-deep" />
          Business date
        </label>
        <input
          id="date"
          name="date"
          type="date"
          defaultValue={selected}
          className={toolbarInputClass}
        />
        <button type="submit" className={buttonClass('secondary', undefined, 'sm')}>
          Show
        </button>
      </form>
      {selected !== today ? (
        <Alert tone="warning">
          Showing <strong>{formatBusinessDate(selected)}</strong>. Today&apos;s business date is{' '}
          {formatBusinessDate(today)}.
        </Alert>
      ) : null}
    </div>
  );
}
