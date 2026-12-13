'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useState, useTransition } from 'react';
import { Drawer } from '@/components/ui/client';
import { Icon } from '@/components/ui/icons';
import { Alert, buttonClass, Field, inputClass } from '@/components/ui/primitives';
import type { ActionResult } from '@/lib/server/actions';
import type { ZoneRow } from '@/lib/server/rpc-schemas';
import { addZonePin, removeZonePin, renameZone, setDeliveriesPaused } from './actions';

type Errors = Record<string, string>;

/** Runs a save action; keeps field errors, the form error and the notice. */
function useSave() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const run = <T,>(action: () => Promise<ActionResult<T>>, onSaved: () => void) => {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        setErrors({});
        setNotice(result.message ?? 'Saved.');
        onSaved();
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
  const reset = () => {
    setErrors({});
    setError(null);
  };
  return { pending, errors, error, notice, run, reset };
}

function TextField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  maxLength,
  inputMode,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
  hint?: string;
  maxLength?: number;
  inputMode?: 'numeric' | 'text';
}) {
  return (
    <Field label={label} htmlFor={id} error={error} required {...(hint ? { hint } : {})}>
      <input
        id={id}
        className={inputClass}
        value={value}
        maxLength={maxLength}
        inputMode={inputMode}
        aria-invalid={error ? true : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

/** A trigger button and a drawer whose form needs a reason. */
function ReasonDrawer({
  trigger,
  title,
  description,
  submitLabel,
  danger = false,
  pending,
  error,
  open,
  setOpen,
  onSubmit,
  children,
}: {
  trigger: ReactNode;
  title: string;
  description?: ReactNode;
  submitLabel: string;
  danger?: boolean;
  pending: boolean;
  error: string | null;
  open: boolean;
  setOpen: (open: boolean) => void;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const formId = `form-${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
  return (
    <>
      {trigger}
      <Drawer
        title={title}
        description={description}
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <>
            <button
              type="button"
              className={buttonClass('secondary')}
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form={formId}
              disabled={pending}
              aria-busy={pending}
              className={buttonClass(danger ? 'danger' : 'primary')}
            >
              {pending ? 'Saving…' : submitLabel}
            </button>
          </>
        }
      >
        <form
          id={formId}
          className="space-y-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          {children}
          {error ? <Alert tone="danger">{error}</Alert> : null}
        </form>
      </Drawer>
    </>
  );
}

/** Rename a zone (name and reason). */
export function RenameZone({ zone }: { zone: ZoneRow }) {
  const save = useSave();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(zone.name);
  const [reason, setReason] = useState('');
  return (
    <ReasonDrawer
      trigger={
        <button
          type="button"
          className={buttonClass('secondary', undefined, 'sm')}
          onClick={() => {
            save.reset();
            setName(zone.name);
            setReason('');
            setOpen(true);
          }}
        >
          <Icon name="pencil" size={15} />
          Rename
        </button>
      }
      title={`Rename ${zone.name}`}
      description="Customers see the zone name when their address is checked."
      submitLabel="Save name"
      pending={save.pending}
      error={save.error}
      open={open}
      setOpen={setOpen}
      onSubmit={() =>
        save.run(
          () => renameZone({ zoneId: zone.id, name, expectedVersion: zone.version, reason }),
          () => setOpen(false),
        )
      }
    >
      <TextField
        id="zone-name"
        label="Zone name"
        value={name}
        onChange={setName}
        error={save.errors.name}
        maxLength={120}
      />
      <TextField
        id="zone-name-reason"
        label="Reason for the change"
        value={reason}
        onChange={setReason}
        error={save.errors.reason}
        maxLength={500}
      />
    </ReasonDrawer>
  );
}

/** Add a PIN code to a zone (inline form). */
export function AddPin({ zone }: { zone: ZoneRow }) {
  const save = useSave();
  const [pinCode, setPinCode] = useState('');
  const [reason, setReason] = useState('');
  const prefix = `pin-${zone.code.toLowerCase()}`;
  return (
    <form
      className="grid items-start gap-2.5 sm:grid-cols-[140px_minmax(0,1fr)_auto]"
      data-testid={`add-pin-${zone.code}`}
      onSubmit={(event) => {
        event.preventDefault();
        save.run(
          () => addZonePin({ zoneId: zone.id, pinCode, reason }),
          () => {
            setPinCode('');
            setReason('');
          },
        );
      }}
    >
      <TextField
        id={`${prefix}-code`}
        label="New PIN code"
        value={pinCode}
        onChange={setPinCode}
        error={save.errors.pinCode}
        maxLength={6}
        inputMode="numeric"
      />
      <TextField
        id={`${prefix}-reason`}
        label="Reason"
        value={reason}
        onChange={setReason}
        error={save.errors.reason}
        maxLength={500}
      />
      <button
        type="submit"
        disabled={save.pending}
        aria-busy={save.pending}
        className={buttonClass('secondary', 'sm:mt-[22px]')}
      >
        {save.pending ? 'Adding…' : 'Add PIN'}
      </button>
      {save.error ? (
        <div className="sm:col-span-3">
          <Alert tone="danger">{save.error}</Alert>
        </div>
      ) : null}
      {save.notice ? (
        <p className="text-[12.5px] font-medium text-brand-deep sm:col-span-3">{save.notice}</p>
      ) : null}
    </form>
  );
}

/** Remove one PIN (drawer with the reason). */
export function RemovePin({ zone, pin }: { zone: ZoneRow; pin: string }) {
  const save = useSave();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  return (
    <ReasonDrawer
      trigger={
        <button
          type="button"
          aria-label={`Remove PIN ${pin}`}
          className="flex size-5 items-center justify-center rounded-full text-ink-3 hover:bg-white hover:text-ink"
          onClick={() => {
            save.reset();
            setReason('');
            setOpen(true);
          }}
        >
          <Icon name="x" size={12} />
        </button>
      }
      title={`Remove PIN ${pin}`}
      description={`From ${zone.name}. Addresses with this PIN can't order until it is added to a zone again.`}
      submitLabel="Remove PIN"
      danger
      pending={save.pending}
      error={save.error ?? save.errors.pinCode ?? null}
      open={open}
      setOpen={setOpen}
      onSubmit={() =>
        save.run(
          () => removeZonePin({ zoneId: zone.id, pinCode: pin, reason }),
          () => setOpen(false),
        )
      }
    >
      <TextField
        id={`remove-${pin}-reason`}
        label="Reason for the change"
        value={reason}
        onChange={setReason}
        error={save.errors.reason}
        maxLength={500}
      />
    </ReasonDrawer>
  );
}

/**
 * Pause or resume deliveries for one zone, or for every zone when `zone` is null. Pausing
 * needs the message customers see.
 */
export function PauseDeliveries({
  zone,
  paused,
  label,
}: {
  zone: ZoneRow | null;
  /** The state to set: true pauses, false resumes. */
  paused: boolean;
  label: string;
}) {
  const save = useSave();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [reason, setReason] = useState('');
  const scope = zone ? zone.name : 'every zone';
  return (
    <ReasonDrawer
      trigger={
        <button
          type="button"
          className={buttonClass(paused ? 'danger' : 'secondary', undefined, zone ? 'sm' : 'md')}
          onClick={() => {
            save.reset();
            setMessage('');
            setReason('');
            setOpen(true);
          }}
        >
          {label}
        </button>
      }
      title={paused ? `Pause deliveries · ${scope}` : `Resume deliveries · ${scope}`}
      description={
        paused
          ? 'Customers see your message and can’t place orders until you resume. Orders already placed are not changed.'
          : 'Customers can order again in the slots that are still open.'
      }
      submitLabel={paused ? 'Pause deliveries' : 'Resume deliveries'}
      danger={paused}
      pending={save.pending}
      error={save.error}
      open={open}
      setOpen={setOpen}
      onSubmit={() =>
        save.run(
          () => setDeliveriesPaused({ zoneId: zone?.id ?? null, paused, message, reason }),
          () => setOpen(false),
        )
      }
    >
      {paused ? (
        <Field
          label="Message for customers"
          htmlFor="pause-message"
          error={save.errors.message}
          hint="For example: We’re not delivering today because of heavy rain."
          required
        >
          <textarea
            id="pause-message"
            className={inputClass}
            rows={3}
            maxLength={300}
            value={message}
            aria-invalid={save.errors.message ? true : undefined}
            onChange={(event) => setMessage(event.target.value)}
          />
        </Field>
      ) : null}
      <TextField
        id="pause-reason"
        label="Reason for the change"
        value={reason}
        onChange={setReason}
        error={save.errors.reason}
        maxLength={500}
      />
    </ReasonDrawer>
  );
}
