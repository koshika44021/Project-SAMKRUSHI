'use client';

import type { DayPackCode, PackReminderSetting, PackSuggestionsSetting } from '@samkrushi/shared';
import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useState, useTransition } from 'react';
import { Drawer } from '@/components/ui/client';
import { Icon } from '@/components/ui/icons';
import { CheckMark, RadioMark, SwitchMark } from '@/components/ui/marks';
import { Alert, Badge, buttonClass, cx, Field, inputClass, Td } from '@/components/ui/primitives';
import type { ActionResult } from '@/lib/server/actions';
import { savePackReminder, savePackSuggestions, savePackType } from './actions';

type Errors = Record<string, string>;

/**
 * Runs a save action. Errors for the form's own fields go next to them; any
 * other message shows above the buttons.
 */
export function useSave(fields: readonly string[]) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const reset = () => {
    setErrors({});
    setError(null);
  };
  const run = (action: () => Promise<ActionResult>, onSaved: () => void) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        reset();
        onSaved();
        router.refresh();
        return;
      }
      const found = (result.error.fieldErrors ?? []).filter((f) => fields.includes(f.field));
      setErrors(Object.fromEntries(found.map((f) => [f.field, f.message])));
      const other = (result.error.fieldErrors ?? []).find((f) => !fields.includes(f.field));
      setError(found.length && !other ? null : (other?.message ?? result.error.message));
    });
  };
  return { pending, errors, error, run, reset };
}

export function ReasonField({
  id,
  value,
  onChange,
  error,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
}) {
  return (
    <Field label="Reason for the change" htmlFor={id} error={error} required>
      <input
        id={id}
        className={inputClass}
        value={value}
        maxLength={500}
        placeholder="For example: founder-approved change"
        aria-invalid={error ? true : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

/** A labelled switch or checkbox row inside a drawer. */
function ToggleRow({
  label,
  help,
  checked,
  onChange,
  kind = 'switch',
  error,
  testId,
}: {
  label: string;
  help?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  kind?: 'switch' | 'radio';
  error?: string | undefined;
  testId?: string;
}) {
  return (
    <div>
      <button
        type="button"
        role={kind === 'switch' ? 'switch' : 'checkbox'}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="flex w-full items-center gap-3 rounded-xl border border-line px-3.5 py-3 text-left hover:bg-surface"
        data-testid={testId}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold text-ink">{label}</span>
          {help ? <span className="block text-xs text-ink-2">{help}</span> : null}
        </span>
        {kind === 'switch' ? <SwitchMark on={checked} /> : <RadioMark on={checked} />}
      </button>
      {error ? (
        <p role="alert" className="mt-1 text-[11.5px] font-medium text-brand-deep">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function DrawerFooter({
  formId,
  pending,
  label,
  onCancel,
}: {
  formId: string;
  pending: boolean;
  label: string;
  onCancel: () => void;
}) {
  return (
    <>
      <button type="button" className={buttonClass('secondary')} onClick={onCancel}>
        Cancel
      </button>
      <button
        type="submit"
        form={formId}
        disabled={pending}
        aria-busy={pending}
        className={buttonClass('primary')}
      >
        {pending ? 'Saving…' : label}
      </button>
    </>
  );
}

const pencilClass =
  'flex size-8 items-center justify-center rounded-lg text-ink-2 hover:bg-surface hover:text-ink';

export interface PackTypeRowData {
  code: DayPackCode;
  name: string;
  days: number;
  isDefault: boolean;
  isVisible: boolean;
  suggestionsEnabled: boolean;
  version: number;
}

/**
 * One row of "Pack types" (design m2-admin 28). The default, "Shown in the
 * app" and the pencil open the drawer with that change made; saving needs a
 * reason. Days and the price rule are fixed (decisions 65, 67, 103).
 */
export function PackTypeRow({ type }: { type: PackTypeRowData }) {
  const { pending, errors, error, run, reset } = useSave(['isVisible', 'isDefault', 'reason']);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({
    isDefault: type.isDefault,
    isVisible: type.isVisible,
    suggestionsEnabled: type.suggestionsEnabled,
    reason: '',
  });
  const show = (change: Partial<typeof draft> = {}) => {
    reset();
    setDraft({
      isDefault: type.isDefault,
      isVisible: type.isVisible,
      suggestionsEnabled: type.suggestionsEnabled,
      reason: '',
      ...change,
    });
    setOpen(true);
  };
  const formId = `pack-type-${type.code}`;
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    run(
      () => savePackType({ code: type.code, expectedVersion: type.version, ...draft }),
      () => setOpen(false),
    );
  };
  return (
    <tr data-testid={`pack-type-${type.code}`}>
      <Td className="font-semibold">{type.name}</Td>
      <Td className="text-right tabular-nums">{type.days}</Td>
      <Td>
        <button
          type="button"
          role="radio"
          aria-checked={type.isDefault}
          aria-label={`${type.name} is the default`}
          disabled={type.isDefault}
          onClick={() => show({ isDefault: true, isVisible: true })}
          className="flex size-8 items-center justify-center rounded-lg enabled:hover:bg-surface"
        >
          <RadioMark on={type.isDefault} />
        </button>
      </Td>
      <Td>
        <button
          type="button"
          role="switch"
          aria-checked={type.isVisible}
          aria-label={`Show the ${type.name} in the app`}
          onClick={() => show({ isVisible: !type.isVisible })}
          className="flex h-8 items-center rounded-lg"
        >
          <SwitchMark on={type.isVisible} />
        </button>
      </Td>
      <Td className="text-ink">Sum of items</Td>
      <Td>
        <Badge tone={type.suggestionsEnabled ? 'success' : 'neutral'}>
          {type.suggestionsEnabled ? 'On' : 'Off'}
        </Badge>
      </Td>
      <Td>
        <div className="flex justify-end">
          <button
            type="button"
            aria-label={`Edit the ${type.name}`}
            onClick={() => show()}
            className={pencilClass}
          >
            <Icon name="pencil" size={16} />
          </button>
        </div>
        <Drawer
          title={`Edit ${type.name}`}
          description={`${type.days} days. Changes apply at once in the app and are audited.`}
          open={open}
          onClose={() => setOpen(false)}
          footer={
            <DrawerFooter
              formId={formId}
              pending={pending}
              label="Save pack type"
              onCancel={() => setOpen(false)}
            />
          }
        >
          <form id={formId} className="space-y-3 text-left" onSubmit={onSubmit}>
            <ToggleRow
              kind="radio"
              label="Default pack"
              help="Selected on Home until the customer picks another. Exactly one pack is the default."
              checked={draft.isDefault}
              onChange={(isDefault) =>
                setDraft((d) => ({ ...d, isDefault, isVisible: isDefault ? true : d.isVisible }))
              }
              error={errors.isDefault}
              testId="pack-type-default"
            />
            <ToggleRow
              label="Shown in the app"
              help="Hidden packs stay on orders already placed; carts move their items elsewhere."
              checked={draft.isVisible}
              onChange={(isVisible) => setDraft((d) => ({ ...d, isVisible }))}
              error={errors.isVisible}
              testId="pack-type-visible"
            />
            <ToggleRow
              label="Suggestions"
              help="The coverage meter and “Fill my pack” for this pack."
              checked={draft.suggestionsEnabled}
              onChange={(suggestionsEnabled) => setDraft((d) => ({ ...d, suggestionsEnabled }))}
              testId="pack-type-suggestions"
            />
            <ReasonField
              id={`${formId}-reason`}
              value={draft.reason}
              onChange={(reason) => setDraft((d) => ({ ...d, reason }))}
              error={errors.reason}
            />
            {error ? <Alert tone="danger">{error}</Alert> : null}
          </form>
        </Drawer>
      </Td>
    </tr>
  );
}

/** The pencils of "Pack reminder": both open one drawer with the time and the text. */
export function ReminderControls({
  value,
  version,
  part,
}: {
  value: PackReminderSetting;
  version: number;
  part: 'time' | 'text';
}) {
  const { pending, errors, error, run, reset } = useSave(['sendAt', 'title', 'body', 'reason']);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ ...value, reason: '' });
  const show = () => {
    reset();
    setDraft({ ...value, reason: '' });
    setOpen(true);
  };
  const formId = `pack-reminder-${part}`;
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    run(
      () => savePackReminder({ ...draft, expectedVersion: version }),
      () => setOpen(false),
    );
  };
  return (
    <>
      <button
        type="button"
        aria-label={part === 'time' ? 'Edit the send time' : 'Edit the reminder text'}
        onClick={show}
        className={pencilClass}
        data-testid={`edit-reminder-${part}`}
      >
        <Icon name="pencil" size={16} />
      </button>
      <Drawer
        title="Edit pack reminder"
        description="One push on the morning of a delivered pack's last day (decisions 68, 83, 102)."
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <DrawerFooter
            formId={formId}
            pending={pending}
            label="Save reminder"
            onCancel={() => setOpen(false)}
          />
        }
      >
        <form id={formId} className="space-y-4 text-left" onSubmit={onSubmit}>
          <Field
            label="Send at"
            htmlFor={`${formId}-time`}
            error={errors.sendAt}
            hint="India time, on the pack's last day. The job runs every 15 minutes."
            required
          >
            <input
              id={`${formId}-time`}
              type="time"
              className={inputClass}
              value={draft.sendAt}
              aria-invalid={errors.sendAt ? true : undefined}
              onChange={(event) => setDraft((d) => ({ ...d, sendAt: event.target.value }))}
            />
          </Field>
          <Field
            label="Title"
            htmlFor={`${formId}-title`}
            error={errors.title}
            hint="{pack} becomes the pack's name, for example “3-day pack”."
            required
          >
            <input
              id={`${formId}-title`}
              className={inputClass}
              value={draft.title}
              maxLength={80}
              aria-invalid={errors.title ? true : undefined}
              onChange={(event) => setDraft((d) => ({ ...d, title: event.target.value }))}
            />
          </Field>
          <Field label="Message" htmlFor={`${formId}-body`} error={errors.body} required>
            <textarea
              id={`${formId}-body`}
              className={cx(inputClass, 'h-auto min-h-20 py-2.5')}
              value={draft.body}
              maxLength={200}
              rows={3}
              aria-invalid={errors.body ? true : undefined}
              onChange={(event) => setDraft((d) => ({ ...d, body: event.target.value }))}
            />
          </Field>
          <ReasonField
            id={`${formId}-reason`}
            value={draft.reason}
            onChange={(reason) => setDraft((d) => ({ ...d, reason }))}
            error={errors.reason}
          />
          {error ? <Alert tone="danger">{error}</Alert> : null}
        </form>
      </Drawer>
    </>
  );
}

export interface CategoryOption {
  code: string;
  name: string;
  /** Leaf categories show under their group. */
  groupName: string | null;
}

/** Ticks one category list (vegetables or fruit); a category in the other list is disabled. */
function CategoryPicker({
  legend,
  options,
  selected,
  taken,
  onChange,
  error,
}: {
  legend: string;
  options: CategoryOption[];
  selected: string[];
  taken: string[];
  onChange: (codes: string[]) => void;
  error?: string | undefined;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-medium text-ink-2">{legend}</legend>
      <div className="max-h-56 overflow-y-auto rounded-xl border border-line">
        {options.map((option) => {
          const on = selected.includes(option.code);
          const off = !on && taken.includes(option.code);
          return (
            <button
              key={option.code}
              type="button"
              role="checkbox"
              aria-checked={on}
              disabled={off}
              onClick={() =>
                onChange(
                  on ? selected.filter((c) => c !== option.code) : [...selected, option.code],
                )
              }
              className={cx(
                'flex w-full items-center gap-3 border-b border-line px-3 py-2 text-left last:border-b-0',
                off ? 'opacity-45' : 'hover:bg-surface',
              )}
            >
              <CheckMark on={on} />
              <span className="min-w-0 flex-1 text-[13px]">
                <span className={option.groupName ? 'text-ink' : 'font-semibold text-ink'}>
                  {option.name}
                </span>
                <span className="ml-1.5 text-[11.5px] text-ink-3">
                  {option.groupName ? `in ${option.groupName}` : 'group'}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-[11.5px] font-medium text-brand-deep">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * The switches and the pencil of "“Fill my pack” suggestions": each opens one
 * drawer with the meter and fill switches and the vegetable and fruit groups.
 */
export function SuggestionsControl({
  value,
  version,
  options,
  part,
  children,
}: {
  value: PackSuggestionsSetting;
  version: number;
  options: CategoryOption[];
  part: 'meter' | 'fill' | 'groups';
  /** The switch picture or the pencil. */
  children?: ReactNode;
}) {
  const { pending, errors, error, run, reset } = useSave([
    'vegetableCategoryCodes',
    'fruitCategoryCodes',
    'reason',
  ]);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ ...value, reason: '' });
  const show = () => {
    reset();
    setDraft({
      ...value,
      ...(part === 'meter' ? { meterEnabled: !value.meterEnabled } : {}),
      ...(part === 'fill' ? { fillEnabled: !value.fillEnabled } : {}),
      reason: '',
    });
    setOpen(true);
  };
  const formId = `pack-suggestions-${part}`;
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    run(
      () => savePackSuggestions({ ...draft, expectedVersion: version }),
      () => setOpen(false),
    );
  };
  const trigger =
    part === 'groups' ? (
      <button
        type="button"
        aria-label="Edit the items it may suggest"
        onClick={show}
        className={pencilClass}
        data-testid="edit-suggestion-groups"
      >
        <Icon name="pencil" size={16} />
      </button>
    ) : (
      <button
        type="button"
        role="switch"
        aria-checked={part === 'meter' ? value.meterEnabled : value.fillEnabled}
        aria-label={part === 'meter' ? 'Coverage meter' : 'Fill my pack'}
        onClick={show}
        className="inline-flex h-8 items-center"
        data-testid={`switch-${part}`}
      >
        {children}
      </button>
    );
  return (
    <>
      {trigger}
      <Drawer
        title="Edit “Fill my pack” suggestions"
        description="Nutrition targets × family members × pack days (ADR-0021 §7)."
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <DrawerFooter
            formId={formId}
            pending={pending}
            label="Save suggestions"
            onCancel={() => setOpen(false)}
          />
        }
      >
        <form id={formId} className="space-y-4 text-left" onSubmit={onSubmit}>
          <ToggleRow
            label="Coverage meter"
            help="Vegetables and fruit in grams, on Home and in My packs."
            checked={draft.meterEnabled}
            onChange={(meterEnabled) => setDraft((d) => ({ ...d, meterEnabled }))}
            testId="suggestions-meter"
          />
          <ToggleRow
            label="“Fill my pack”"
            help="Adds suggested items; the customer can untick any of them."
            checked={draft.fillEnabled}
            onChange={(fillEnabled) => setDraft((d) => ({ ...d, fillEnabled }))}
            testId="suggestions-fill"
          />
          <CategoryPicker
            legend="Count as vegetables"
            options={options}
            selected={draft.vegetableCategoryCodes}
            taken={draft.fruitCategoryCodes}
            onChange={(vegetableCategoryCodes) =>
              setDraft((d) => ({ ...d, vegetableCategoryCodes }))
            }
            error={errors.vegetableCategoryCodes}
          />
          <CategoryPicker
            legend="Count as fruit"
            options={options}
            selected={draft.fruitCategoryCodes}
            taken={draft.vegetableCategoryCodes}
            onChange={(fruitCategoryCodes) => setDraft((d) => ({ ...d, fruitCategoryCodes }))}
            error={errors.fruitCategoryCodes}
          />
          <Alert tone="info">
            A group counts all its categories. The meter and “Fill my pack” stay hidden until both
            lists name a category.
          </Alert>
          <ReasonField
            id={`${formId}-reason`}
            value={draft.reason}
            onChange={(reason) => setDraft((d) => ({ ...d, reason }))}
            error={errors.reason}
          />
          {error ? <Alert tone="danger">{error}</Alert> : null}
        </form>
      </Drawer>
    </>
  );
}
