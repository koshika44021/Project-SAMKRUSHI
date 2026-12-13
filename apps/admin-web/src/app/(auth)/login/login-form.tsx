'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { staffLoginSchema } from '@samkrushi/shared';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Icon } from '@/components/ui/icons';
import { Alert, buttonClass, Field, IconInput } from '@/components/ui/primitives';
import { signIn } from './actions';

type LoginValues = z.input<typeof staffLoginSchema>;

export function LoginForm({ next }: { next?: string }) {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginValues>({
    resolver: zodResolver(staffLoginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    startTransition(async () => {
      const result = await signIn(values, next);
      // A successful sign-in redirects; anything returned is an error.
      if (result && !result.ok) setFormError(result.error.message);
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="mt-8 flex flex-col gap-[18px]">
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <Field label="Work email" htmlFor="email" error={errors.email?.message}>
        <IconInput
          icon="mail"
          id="email"
          type="email"
          autoComplete="username"
          aria-invalid={Boolean(errors.email)}
          {...register('email')}
        />
      </Field>
      <Field label="Password" htmlFor="password" error={errors.password?.message}>
        <IconInput
          icon="lock"
          id="password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="current-password"
          aria-invalid={Boolean(errors.password)}
          {...register('password')}
          end={
            <button
              type="button"
              onClick={() => setShowPassword((shown) => !shown)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              className="flex size-8 items-center justify-center rounded-lg text-ink/50 hover:bg-surface hover:text-ink"
            >
              <Icon name={showPassword ? 'eyeOff' : 'eye'} size={17} />
            </button>
          }
        />
      </Field>
      <p className="-mt-0.5 text-right text-[13px] text-ink-2">
        Forgot password? <b className="font-semibold text-brand-deep">Ask an admin</b>
      </p>
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className={buttonClass('primary', 'mt-1.5 w-full', 'lg')}
      >
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
