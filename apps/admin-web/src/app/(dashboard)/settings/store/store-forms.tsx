'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState, useTransition } from 'react';
import { SubmitButton } from '@/components/ui/client';
import { Alert, Field, inputClass } from '@/components/ui/primitives';
import type { ActionResult } from '@/lib/server/actions';
import { saveStoreName, saveSupportContacts } from './actions';

type Errors = Record<string, string>;

/** Runs a save action and keeps field errors, the form error and the notice. */
function useSave() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const run = (action: () => Promise<ActionResult>, onSaved: () => void) => {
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
  return { pending, errors, error, notice, run };
}

function ReasonField({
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
        placeholder="For example: founder-approved name"
        aria-invalid={error ? true : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

/** Store display name (super_admin). */
export function StoreNameForm({ value, version }: { value: string; version: number | null }) {
  const { pending, errors, error, notice, run } = useSave();
  const [name, setName] = useState(value);
  const [reason, setReason] = useState('');
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    run(
      () => saveStoreName({ name, expectedVersion: version, reason }),
      () => setReason(''),
    );
  };
  return (
    <form className="space-y-3" onSubmit={onSubmit} data-testid="store-name-form">
      <Field
        label="Store name"
        htmlFor="store-name"
        error={errors.name}
        hint="Shown to customers in the app and on the payment page."
        required
      >
        <input
          id="store-name"
          className={inputClass}
          value={name}
          maxLength={60}
          aria-invalid={errors.name ? true : undefined}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <ReasonField
        id="store-name-reason"
        value={reason}
        onChange={setReason}
        error={errors.reason}
      />
      <div className="flex items-center gap-3">
        <SubmitButton pending={pending}>Save name</SubmitButton>
        {notice ? <p className="text-[12.5px] font-medium text-brand-deep">{notice}</p> : null}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </form>
  );
}

/** Support phone, email and hours (super_admin). */
export function SupportContactsForm({
  value,
  version,
}: {
  value: { phone: string; email: string; hours: string };
  version: number | null;
}) {
  const { pending, errors, error, notice, run } = useSave();
  const [contacts, setContacts] = useState(value);
  const [reason, setReason] = useState('');
  const set = (key: keyof typeof value) => (next: string) =>
    setContacts((current) => ({ ...current, [key]: next }));
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    run(
      () => saveSupportContacts({ ...contacts, expectedVersion: version, reason }),
      () => setReason(''),
    );
  };
  return (
    <form className="space-y-3" onSubmit={onSubmit} data-testid="support-contacts-form">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Support phone"
          htmlFor="support-phone"
          error={errors.phone}
          hint="10-digit mobile, or a number starting with +"
          required
        >
          <input
            id="support-phone"
            className={inputClass}
            value={contacts.phone}
            inputMode="tel"
            aria-invalid={errors.phone ? true : undefined}
            onChange={(event) => set('phone')(event.target.value)}
          />
        </Field>
        <Field label="Support email" htmlFor="support-email" error={errors.email} required>
          <input
            id="support-email"
            type="email"
            className={inputClass}
            value={contacts.email}
            aria-invalid={errors.email ? true : undefined}
            onChange={(event) => set('email')(event.target.value)}
          />
        </Field>
      </div>
      <Field
        label="Support hours"
        htmlFor="support-hours"
        error={errors.hours}
        hint="For example: Every day, 7 AM to 7 PM"
        required
      >
        <input
          id="support-hours"
          className={inputClass}
          value={contacts.hours}
          maxLength={120}
          aria-invalid={errors.hours ? true : undefined}
          onChange={(event) => set('hours')(event.target.value)}
        />
      </Field>
      <ReasonField
        id="support-contacts-reason"
        value={reason}
        onChange={setReason}
        error={errors.reason}
      />
      <div className="flex items-center gap-3">
        <SubmitButton pending={pending}>Save contacts</SubmitButton>
        {notice ? <p className="text-[12.5px] font-medium text-brand-deep">{notice}</p> : null}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </form>
  );
}
