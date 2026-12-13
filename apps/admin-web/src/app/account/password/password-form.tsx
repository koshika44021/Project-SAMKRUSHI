'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  ownPasswordChangeSchema,
  STAFF_PASSWORD_RULES,
  staffPasswordChecks,
} from '@samkrushi/shared';
import { useState, useTransition } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';
import { Icon } from '@/components/ui/icons';
import { Alert, buttonClass, cx, Field, IconInput } from '@/components/ui/primitives';
import { changeOwnPassword } from './actions';

type Values = z.input<typeof ownPasswordChangeSchema>;

const RULES = [
  ['length', `At least ${STAFF_PASSWORD_RULES.minLength} characters`],
  ['cases', 'Upper and lower case letters'],
  ['digit', 'At least one number'],
] as const;

export function PasswordForm() {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(ownPasswordChangeSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });
  const checks = staffPasswordChecks(useWatch({ control, name: 'newPassword' }) ?? '');

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    startTransition(async () => {
      const result = await changeOwnPassword(values);
      if (result && !result.ok) {
        setFormError(result.error.message);
        for (const fe of result.error.fieldErrors ?? []) {
          setError(fe.field as keyof Values, { message: fe.message });
        }
      }
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3.5">
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <Field
        label="New password"
        htmlFor="newPassword"
        error={errors.newPassword?.message}
        required
      >
        <IconInput
          icon="lock"
          id="newPassword"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.newPassword)}
          aria-describedby="password-rules"
          {...register('newPassword')}
        />
      </Field>
      <ul id="password-rules" className="flex flex-col gap-1.5 px-0.5 text-[12.5px]">
        {RULES.map(([key, text]) => (
          <li key={key} className={cx('flex items-center gap-2', !checks[key] && 'text-ink-2')}>
            <Icon
              name={checks[key] ? 'check' : 'circle'}
              size={15}
              strokeWidth={checks[key] ? 2.6 : 1.8}
              className={checks[key] ? 'text-brand-deep' : 'text-ink-3'}
            />
            {text}
            <span className="sr-only">{checks[key] ? ' (done)' : ' (not yet)'}</span>
          </li>
        ))}
      </ul>
      <Field
        label="Confirm new password"
        htmlFor="confirmPassword"
        error={errors.confirmPassword?.message}
        required
      >
        <IconInput
          icon="lock"
          id="confirmPassword"
          type="password"
          autoComplete="new-password"
          placeholder="Type it again"
          aria-invalid={Boolean(errors.confirmPassword)}
          {...register('confirmPassword')}
        />
      </Field>
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className={buttonClass('primary', 'w-full', 'lg')}
      >
        {pending ? 'Saving…' : 'Save password'}
      </button>
    </form>
  );
}
