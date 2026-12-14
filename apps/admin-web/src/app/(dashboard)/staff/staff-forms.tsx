'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  ROLE_LABELS,
  STAFF_PASSWORD_RULES,
  STAFF_ROLES,
  type StaffRole,
  staffCreateSchema,
} from '@samkrushi/shared';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { ConfirmDialog, SubmitButton } from '@/components/ui/client';
import { Alert, buttonClass, Field, inputClass, Note } from '@/components/ui/primitives';
import { changeStaffRoles, changeStaffStatus, createStaff, resetStaffPassword } from './actions';

/** Riders use the rider route (Phase 7); every other staff role can be assigned now. */
const ASSIGNABLE_ROLES = STAFF_ROLES;

/** What each role opens, for the role cards (m1 design 18; the capabilities in shared access.ts). */
const ROLE_HINTS: Record<StaffRole, string> = {
  super_admin: 'Everything, including staff, settings and audit',
  operations_admin: 'Farmers, supply, procurement, stock and orders',
  finance_admin: 'Payments, refunds, COD cash and reports',
  dispatch_admin: 'Dispatch board and riders',
  support_agent: 'Support chats and account deletions',
  rider: 'Their own deliveries on the rider route',
  viewer: 'Read-only, with masked phone numbers',
};

type CreateValues = z.input<typeof staffCreateSchema>;

/** "Add staff" and the m1 design 18 modal around the create form. */
export function AddStaffButton() {
  return (
    <ConfirmDialog triggerLabel="Add staff" triggerVariant="primary" title="Add staff member">
      {(close) => <CreateStaffForm onCancel={close} />}
    </ConfirmDialog>
  );
}

export function CreateStaffForm({ onCancel }: { onCancel: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<CreateValues>({
    resolver: zodResolver(staffCreateSchema),
    defaultValues: { email: '', fullName: '', roles: [], temporaryPassword: '' },
  });

  const onSubmit = handleSubmit((values) => {
    setMessage(null);
    startTransition(async () => {
      const result = await createStaff(values);
      if (result.ok) {
        setMessage({ tone: 'success', text: result.message ?? 'Created.' });
        reset();
        router.refresh();
        return;
      }
      setMessage({ tone: 'danger', text: result.error.message });
      for (const fe of result.error.fieldErrors ?? [])
        setError(fe.field as keyof CreateValues, { message: fe.message });
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <p className="-mt-1 text-[13px] text-ink-2">They set their own password at first sign-in.</p>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="fullName" error={errors.fullName?.message} required>
          <input id="fullName" className={inputClass} {...register('fullName')} />
        </Field>
        <Field label="Work email" htmlFor="staffEmail" error={errors.email?.message} required>
          <input
            id="staffEmail"
            type="email"
            autoComplete="off"
            className={inputClass}
            {...register('email')}
          />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-xs font-medium text-ink-2">
          Roles <span className="text-brand-deep">*</span>
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {ASSIGNABLE_ROLES.map((role) => (
            <label
              key={role}
              className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line-2 bg-white p-3 has-checked:border-brand has-checked:bg-tint"
            >
              <input
                type="checkbox"
                value={role}
                className="mt-0.5 size-4 shrink-0 accent-brand"
                {...register('roles')}
              />
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold">{ROLE_LABELS[role]}</span>
                <span className="block text-xs text-ink-2">{ROLE_HINTS[role]}</span>
              </span>
            </label>
          ))}
        </div>
        {errors.roles?.message ? (
          <p className="mt-1 text-xs text-brand-deep">{errors.roles.message}</p>
        ) : null}
      </fieldset>
      <Field
        label="Temporary password"
        htmlFor="temporaryPassword"
        error={errors.temporaryPassword?.message}
        required
        hint={`At least ${STAFF_PASSWORD_RULES.minLength} characters with upper and lower case letters and a digit.`}
      >
        <input
          id="temporaryPassword"
          type="password"
          autoComplete="new-password"
          className={inputClass}
          {...register('temporaryPassword')}
        />
      </Field>
      <Note icon="key">
        They must change the temporary password at first sign-in. Share it privately.
      </Note>
      <div className="-mx-6 flex justify-end gap-2.5 border-t border-line px-6 pt-4">
        <button type="button" className={buttonClass('secondary')} onClick={onCancel}>
          Cancel
        </button>
        <SubmitButton pending={pending}>Create account</SubmitButton>
      </div>
    </form>
  );
}

export function StaffRowActions({
  userId,
  isActive,
  roles,
}: {
  userId: string;
  isActive: boolean;
  roles: StaffRole[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [selectedRoles, setSelectedRoles] = useState<StaffRole[]>(roles);
  const [tempPassword, setTempPassword] = useState('');

  const run = (
    fn: () => Promise<{
      ok: boolean;
      error?: { message: string; fieldErrors?: { message: string }[] };
    }>,
    close: () => void,
  ) => {
    setError(null);
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        close();
        setReason('');
        setTempPassword('');
        router.refresh();
      } else {
        setError(
          result.error?.fieldErrors?.[0]?.message ?? result.error?.message ?? 'Could not save.',
        );
      }
    });
  };

  const reasonField = (id: string) => (
    <Field label="Reason" htmlFor={id} required>
      <input
        id={id}
        className={inputClass}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
    </Field>
  );
  const footer = (close: () => void, label: string, variant: 'primary' | 'danger' = 'primary') => (
    <div className="flex justify-end gap-2">
      <button type="button" className={buttonClass('secondary')} onClick={close}>
        Cancel
      </button>
      <SubmitButton pending={pending} variant={variant}>
        {label}
      </SubmitButton>
    </div>
  );

  return (
    <div className="flex flex-wrap gap-1">
      <ConfirmDialog triggerLabel="Roles" title="Change roles">
        {(close) => (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => changeStaffRoles({ userId, roles: selectedRoles, reason }), close);
            }}
          >
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <div className="flex flex-wrap gap-3">
              {ASSIGNABLE_ROLES.map((role) => (
                <label key={role} className="flex items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    checked={selectedRoles.includes(role)}
                    onChange={(e) =>
                      setSelectedRoles((prev) =>
                        e.target.checked ? [...prev, role] : prev.filter((r) => r !== role),
                      )
                    }
                  />
                  {ROLE_LABELS[role]}
                </label>
              ))}
            </div>
            {reasonField(`roles-reason-${userId}`)}
            {footer(close, 'Save roles')}
          </form>
        )}
      </ConfirmDialog>
      <ConfirmDialog triggerLabel="Reset password" title="Set a temporary password">
        {(close) => (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () => resetStaffPassword({ userId, temporaryPassword: tempPassword, reason }),
                close,
              );
            }}
          >
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <Field
              label="Temporary password"
              htmlFor={`temp-${userId}`}
              required
              hint="Share it securely. It must be changed at next sign-in."
            >
              <input
                id={`temp-${userId}`}
                type="password"
                autoComplete="new-password"
                className={inputClass}
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
              />
            </Field>
            {reasonField(`reset-reason-${userId}`)}
            {footer(close, 'Set password')}
          </form>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        triggerLabel={isActive ? 'Deactivate' : 'Reactivate'}
        triggerVariant={isActive ? 'danger' : 'secondary'}
        title={isActive ? 'Deactivate staff member' : 'Reactivate staff member'}
      >
        {(close) => (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => changeStaffStatus({ userId, isActive: !isActive, reason }), close);
            }}
          >
            {isActive ? (
              <p className="text-sm text-ink-2">They lose access immediately and cannot sign in.</p>
            ) : null}
            {error ? <Alert tone="danger">{error}</Alert> : null}
            {reasonField(`status-reason-${userId}`)}
            {footer(close, isActive ? 'Deactivate' : 'Reactivate', isActive ? 'danger' : 'primary')}
          </form>
        )}
      </ConfirmDialog>
    </div>
  );
}
