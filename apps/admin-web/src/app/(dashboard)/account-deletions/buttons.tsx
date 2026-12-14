'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ConfirmDialog, SubmitButton } from '@/components/ui/client';
import { Alert, buttonClass, Field, inputClass } from '@/components/ui/primitives';
import { decideDeletion, retryDeletion } from '../support/actions';

type Result = {
  ok: boolean;
  message?: string;
  error?: { message: string; fieldErrors?: { message: string }[] };
};

function useRunner() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const run = (fn: () => Promise<Result>, onDone?: () => void) => {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        setNotice(result.message ?? null);
        onDone?.();
        router.refresh();
      } else {
        setError(
          result.error?.fieldErrors?.[0]?.message ?? result.error?.message ?? 'Could not save.',
        );
      }
    });
  };
  return { pending, error, notice, run };
}

export function DecideDeletionButtons({
  deletionId,
  version,
  blocked,
}: {
  deletionId: string;
  version: number;
  blocked: boolean;
}) {
  const { pending, error, notice, run } = useRunner();
  const [note, setNote] = useState('');
  return (
    <div className="flex flex-wrap items-start gap-2">
      {blocked ? null : (
        <ConfirmDialog
          triggerLabel="Approve and delete"
          triggerVariant="danger"
          title="Delete this customer's account"
        >
          {(close) => (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                run(
                  () =>
                    decideDeletion({
                      deletionId,
                      decision: 'approve',
                      note,
                      expectedVersion: version,
                    }),
                  close,
                );
              }}
            >
              <p className="text-sm text-ink-2">
                Name, phone, email, addresses, family members and support photos are removed and
                sign-in is closed. Orders, payments and refunds stay, without personal details. This
                cannot be undone.
              </p>
              {error ? <Alert tone="danger">{error}</Alert> : null}
              <Field label="Note (optional)" htmlFor={`del-note-${deletionId}`}>
                <input
                  id={`del-note-${deletionId}`}
                  className={inputClass}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
              </Field>
              <div className="flex justify-end gap-2">
                <button type="button" className={buttonClass('secondary')} onClick={close}>
                  Back
                </button>
                <SubmitButton pending={pending} variant="danger">
                  Delete account
                </SubmitButton>
              </div>
            </form>
          )}
        </ConfirmDialog>
      )}
      <ConfirmDialog triggerLabel="Reject" triggerVariant="secondary" title="Reject the request">
        {(close) => (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              run(
                () =>
                  decideDeletion({
                    deletionId,
                    decision: 'reject',
                    note,
                    expectedVersion: version,
                  }),
                close,
              );
            }}
          >
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <Field label="Note for the customer" htmlFor={`del-reject-${deletionId}`} required>
              <input
                id={`del-reject-${deletionId}`}
                className={inputClass}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <button type="button" className={buttonClass('secondary')} onClick={close}>
                Back
              </button>
              <SubmitButton pending={pending}>Reject request</SubmitButton>
            </div>
          </form>
        )}
      </ConfirmDialog>
      {notice ? (
        <p className="w-full text-sm text-brand-deep" data-testid="deletion-notice">
          {notice}
        </p>
      ) : null}
    </div>
  );
}

export function FinishDeletionButton({ deletionId }: { deletionId: string }) {
  const { pending, error, notice, run } = useRunner();
  return (
    <span>
      <button
        type="button"
        className={buttonClass('secondary')}
        disabled={pending}
        onClick={() => run(() => retryDeletion(deletionId))}
      >
        Finish
      </button>
      {error ? <span className="ml-2 text-xs text-brand-deep">{error}</span> : null}
      {notice ? <span className="ml-2 text-xs text-brand-deep">{notice}</span> : null}
    </span>
  );
}
