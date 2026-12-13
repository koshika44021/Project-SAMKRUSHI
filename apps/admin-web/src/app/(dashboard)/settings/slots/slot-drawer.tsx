'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState, useTransition } from 'react';
import { Drawer } from '@/components/ui/client';
import { Icon } from '@/components/ui/icons';
import { Alert, buttonClass, Field, inputClass } from '@/components/ui/primitives';
import type { DeliverySlotRow } from '@/lib/server/rpc-schemas';
import { saveDeliverySlot } from './actions';

/** IST date and "HH:MM" of an instant, for the cutoff fields. */
function istParts(iso: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
  };
}

/** The day before a business date ("2026-12-14" → "2026-12-13"). */
function dayBefore(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

interface Draft {
  slotDate: string;
  startsAt: string;
  endsAt: string;
  cutoffDate: string;
  cutoffTime: string;
  capacity: string;
  status: 'open' | 'closed';
  reason: string;
}

/**
 * Add slot / Edit slot drawer (m1 Settings design). A slot with orders keeps its date and
 * window, so those fields are read-only; every save needs a reason.
 */
export function SlotDrawer({
  zoneId,
  zoneName,
  date,
  slot,
}: {
  zoneId: string;
  zoneName: string;
  date: string;
  /** The slot to edit; undefined adds a new one. */
  slot?: DeliverySlotRow | undefined;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const initial = (): Draft => {
    if (slot) {
      const cutoff = istParts(slot.cutoffAt);
      return {
        slotDate: slot.slotDate,
        startsAt: slot.startsAt.slice(0, 5),
        endsAt: slot.endsAt.slice(0, 5),
        cutoffDate: cutoff.date,
        cutoffTime: cutoff.time,
        capacity: String(slot.capacity),
        status: slot.status,
        reason: '',
      };
    }
    return {
      slotDate: date,
      startsAt: '',
      endsAt: '',
      cutoffDate: dayBefore(date),
      cutoffTime: '',
      capacity: '',
      status: 'open',
      reason: '',
    };
  };
  const [draft, setDraft] = useState<Draft>(initial);
  const set = (key: keyof Draft) => (value: string) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const locked = Boolean(slot?.hasOrders);
  const title = slot
    ? `Edit slot · ${slot.startsAt.slice(0, 5)}–${slot.endsAt.slice(0, 5)}`
    : 'Add slot';

  const show = () => {
    setDraft(initial());
    setErrors({});
    setError(null);
    setOpen(true);
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await saveDeliverySlot({
        slotId: slot?.id ?? null,
        zoneId,
        ...draft,
        expectedVersion: slot?.version ?? null,
      });
      if (result.ok) {
        setOpen(false);
        router.refresh();
        return;
      }
      const fields = Object.fromEntries(
        (result.error.fieldErrors ?? []).map((f) => [f.field, f.message]),
      );
      setErrors(fields);
      setError(Object.keys(fields).length ? null : result.error.message);
    });
  };
  const input = (
    key: keyof Draft,
    label: string,
    type: string,
    extra: { disabled?: boolean } = {},
  ) => (
    <Field label={label} htmlFor={`slot-${key}`} error={errors[key]} required>
      <input
        id={`slot-${key}`}
        type={type}
        className={inputClass}
        value={draft[key]}
        disabled={extra.disabled}
        aria-invalid={errors[key] ? true : undefined}
        onChange={(event) => set(key)(event.target.value)}
      />
    </Field>
  );

  return (
    <>
      {slot ? (
        <button
          type="button"
          onClick={show}
          aria-label={`Edit slot ${slot.startsAt.slice(0, 5)}–${slot.endsAt.slice(0, 5)}`}
          className="flex size-8 items-center justify-center rounded-lg text-ink-2 hover:bg-surface hover:text-ink"
        >
          <Icon name="pencil" size={16} />
        </button>
      ) : (
        <button type="button" onClick={show} className={buttonClass('secondary', undefined, 'sm')}>
          <Icon name="plus" size={16} />
          Add slot
        </button>
      )}
      <Drawer
        title={title}
        description={`${zoneName}. Changes apply at once and are audited.`}
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              className={buttonClass('secondary')}
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="slot-form"
              disabled={pending}
              aria-busy={pending}
              className={buttonClass('primary')}
            >
              {pending ? 'Saving…' : slot ? 'Save slot' : 'Add slot'}
            </button>
          </div>
        }
      >
        <form id="slot-form" className="space-y-4" onSubmit={onSubmit}>
          {locked ? (
            <Alert tone="info">
              This slot has orders, so its date and window stay. To change them, close this slot and
              add a new one.
            </Alert>
          ) : null}
          {input('slotDate', 'Delivery date', 'date', { disabled: locked })}
          <div className="grid grid-cols-2 gap-3">
            {input('startsAt', 'Window starts', 'time', { disabled: locked })}
            {input('endsAt', 'Window ends', 'time', { disabled: locked })}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {input('cutoffDate', 'Order cutoff date', 'date')}
            {input('cutoffTime', 'Order cutoff time', 'time')}
          </div>
          {input('capacity', 'Capacity (orders)', 'number')}
          <Field label="Status" htmlFor="slot-status" error={errors.status} required>
            <select
              id="slot-status"
              className={inputClass}
              value={draft.status}
              onChange={(event) => set('status')(event.target.value)}
            >
              <option value="open">Open for orders</option>
              <option value="closed">Closed</option>
            </select>
          </Field>
          {input('reason', 'Reason for the change', 'text')}
          {error ? <Alert tone="danger">{error}</Alert> : null}
        </form>
      </Drawer>
    </>
  );
}
