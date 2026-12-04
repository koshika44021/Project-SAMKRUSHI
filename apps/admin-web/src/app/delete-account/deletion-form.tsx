'use client';

import { DELETION_BLOCKER_MESSAGES, normalizeIndianMobile } from '@samkrushi/shared';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useMemo, useState, useTransition } from 'react';
import { Alert, buttonClass, Field, inputClass } from '@/components/ui/primitives';
import { submitDeletionRequest } from './actions';

type Step = 'phone' | 'code' | 'confirm' | 'done';

/**
 * Phone OTP → confirm → request (same workflow as the app). The OTP session
 * lives only in this page's memory and is signed out when done.
 */
export function DeletionForm({
  supabaseUrl,
  publishableKey,
}: {
  supabaseUrl: string;
  publishableKey: string;
}) {
  const client: SupabaseClient = useMemo(
    () =>
      createClient(supabaseUrl, publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
    [supabaseUrl, publishableKey],
  );
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [reason, setReason] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const e164 = normalizeIndianMobile(phone);

  const sendCode = () =>
    startTransition(async () => {
      setError(null);
      if (!e164) {
        setError('Enter the 10-digit mobile number you use in the SAMKRUSHI app.');
        return;
      }
      const { error: sendError } = await client.auth.signInWithOtp({
        phone: e164,
        options: { shouldCreateUser: false },
      });
      if (sendError) {
        setError(
          'We could not send a code to this number. Check the number, or try again in a minute.',
        );
        return;
      }
      setStep('code');
    });

  const verify = () =>
    startTransition(async () => {
      setError(null);
      const { data, error: verifyError } = await client.auth.verifyOtp({
        phone: e164 ?? '',
        token: code.trim(),
        type: 'sms',
      });
      if (verifyError || !data.session) {
        setError("That code didn't work or has expired. Try again.");
        return;
      }
      setToken(data.session.access_token);
      setStep('confirm');
    });

  const submit = () =>
    startTransition(async () => {
      setError(null);
      if (!token) return;
      const response = await submitDeletionRequest(token, reason);
      if (!response.ok) {
        setError(response.error.message);
        if (response.error.code === 'UNAUTHENTICATED') setStep('phone');
        return;
      }
      const data = response.data;
      if (data.outcome === 'blocked') {
        setError(data.blockers.map((b) => DELETION_BLOCKER_MESSAGES[b]).join(' '));
        return;
      }
      setResult(
        data.outcome === 'existing'
          ? 'We already have your request. Our team is reviewing it.'
          : 'Request received. Our team reviews it and removes your personal data; you can check the status in the app.',
      );
      setStep('done');
      await client.auth.signOut();
    });

  return (
    <div className="space-y-4">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {step === 'phone' ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            sendCode();
          }}
        >
          <Field label="Mobile number" htmlFor="delete-phone" required>
            <input
              id="delete-phone"
              className={inputClass}
              inputMode="tel"
              autoComplete="tel-national"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </Field>
          <button type="submit" className={buttonClass('primary')} disabled={pending}>
            Send code
          </button>
        </form>
      ) : null}
      {step === 'code' ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            verify();
          }}
        >
          <Field label="6-digit code sent to your phone" htmlFor="delete-code" required>
            <input
              id="delete-code"
              className={inputClass}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </Field>
          <button type="submit" className={buttonClass('primary')} disabled={pending}>
            Verify
          </button>
        </form>
      ) : null}
      {step === 'confirm' ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Field label="Why are you leaving? (optional)" htmlFor="delete-reason">
            <input
              id="delete-reason"
              className={inputClass}
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <button type="submit" className={buttonClass('danger')} disabled={pending}>
            Request account deletion
          </button>
        </form>
      ) : null}
      {step === 'done' && result ? <Alert tone="success">{result}</Alert> : null}
    </div>
  );
}
