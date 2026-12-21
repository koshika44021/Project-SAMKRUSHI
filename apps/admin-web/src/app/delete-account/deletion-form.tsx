'use client';

import { DELETION_BLOCKER_MESSAGES, normalizeIndianMobile } from '@samkrushi/shared';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useMemo, useState, useTransition } from 'react';
import { CodeInput, useCountdown } from '@/components/ui/client';
import { Icon } from '@/components/ui/icons';
import { Alert, buttonClass, Field, IconInput, inputClass, Note } from '@/components/ui/primitives';
import { formatCountdown, formatPhone } from '@/lib/format';
import { submitDeletionRequest } from './actions';

type Step = 'phone' | 'code' | 'confirm' | 'done';

/** Supabase Auth's default wait between two codes to one number (`sms.max_frequency`, 60 s). */
const RESEND_AFTER_SECONDS = 60;

/**
 * What blocks a deletion (DELETION_BLOCKER_MESSAGES, decision 82), in the words of the m2
 * design's note (m2-admin 33).
 */
const BLOCKERS_NOTE =
  'We can’t delete an account while an order or a milk booking is active, a refund is pending, or your SAMKRUSHI wallet has money in it. Contact us and we’ll pay the balance to you. Your family details are deleted with the account.';

/** "resend in 0:42", then a "Resend code" button. Remount (a new key) after each send. */
function ResendCode({ onResend, disabled }: { onResend: () => void; disabled: boolean }) {
  const left = useCountdown(RESEND_AFTER_SECONDS);
  if (left > 0) return <>resend in {formatCountdown(left)}</>;
  return (
    <button
      type="button"
      onClick={onResend}
      disabled={disabled}
      className="font-semibold text-brand-deep hover:underline disabled:opacity-50"
    >
      Resend code
    </button>
  );
}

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
  const [sentTo, setSentTo] = useState('');
  const [sentAt, setSentAt] = useState(0);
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
      setSentTo(e164);
      setSentAt(Date.now());
      setCode('');
      setStep('code');
    });

  const verify = () =>
    startTransition(async () => {
      setError(null);
      const { data, error: verifyError } = await client.auth.verifyOtp({
        phone: sentTo,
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

  const submitButton = buttonClass('primary', 'w-full', 'lg');

  return (
    <div className="flex flex-col gap-4">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {step === 'phone' || step === 'code' ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (step === 'phone') sendCode();
            else verify();
          }}
        >
          <Field label="Phone number" htmlFor="delete-phone" required>
            <IconInput
              icon="phone"
              id="delete-phone"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="10-digit mobile number"
              value={phone}
              onChange={(event) => {
                setPhone(event.target.value);
                // A changed number needs a new code.
                if (step === 'code') {
                  setStep('phone');
                  setCode('');
                }
              }}
            />
          </Field>
          {step === 'code' ? (
            <div>
              <label htmlFor="delete-code" className="mb-1.5 block text-xs font-medium text-ink-2">
                6-digit code<span className="text-brand-deep"> *</span>
              </label>
              <CodeInput
                id="delete-code"
                length={6}
                value={code}
                onChange={setCode}
                describedBy="delete-code-help"
              />
              <p id="delete-code-help" className="mt-1.5 text-[11.5px] text-ink-3">
                Code sent to {formatPhone(sentTo)} ·{' '}
                <ResendCode key={sentAt} onResend={sendCode} disabled={pending} />
              </p>
            </div>
          ) : null}
          <Note>{BLOCKERS_NOTE}</Note>
          <button type="submit" className={submitButton} disabled={pending}>
            {step === 'phone' ? 'Send code' : 'Verify'}
          </button>
        </form>
      ) : null}
      {step === 'confirm' ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <p className="flex items-center gap-2 text-[13px] font-medium text-ink">
            <Icon name="check" size={16} strokeWidth={2.6} className="text-brand-deep" />
            Phone number verified: {formatPhone(sentTo)}
          </p>
          <Field label="Why are you leaving? (optional)" htmlFor="delete-reason">
            <input
              id="delete-reason"
              className={inputClass}
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <Note>{BLOCKERS_NOTE}</Note>
          <button type="submit" className={submitButton} disabled={pending}>
            Request deletion
          </button>
        </form>
      ) : null}
      {step === 'done' && result ? <Alert tone="success">{result}</Alert> : null}
    </div>
  );
}
