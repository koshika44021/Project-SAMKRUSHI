'use client';

import { POLICY_LABELS, PUBLISHABLE_POLICIES, type PublishablePolicy } from '@samkrushi/shared';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ConfirmDialog, SubmitButton } from '@/components/ui/client';
import { Alert, buttonClass, Field, inputClass } from '@/components/ui/primitives';
import { publishPolicy } from './actions';

/** Paste approved text and publish it as the next version (decision 55). */
export function PublishPolicyForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [type, setType] = useState<PublishablePolicy>('privacy');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      <Field label="Policy" htmlFor="policy-type" required>
        <select
          id="policy-type"
          className={inputClass}
          value={type}
          onChange={(event) => setType(event.target.value as PublishablePolicy)}
        >
          {PUBLISHABLE_POLICIES.map((p) => (
            <option key={p} value={p}>
              {POLICY_LABELS[p]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Title" htmlFor="policy-title" required>
        <input
          id="policy-title"
          className={inputClass}
          maxLength={200}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>
      <Field label="Approved text" htmlFor="policy-body" required>
        <textarea
          id="policy-body"
          className={inputClass}
          rows={12}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder={'# Heading\n\nParagraph text.\n\n- List item'}
        />
      </Field>
      <p className="text-xs text-slate-500">
        Plain text with simple formatting: a line starting with # is a heading, - starts a list
        item, a blank line starts a new paragraph.
      </p>
      <Field label="Approved by / reason" htmlFor="policy-reason" required>
        <input
          id="policy-reason"
          className={inputClass}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      {notice ? (
        <p className="text-sm text-emerald-700" data-testid="policy-notice">
          {notice}
        </p>
      ) : null}
      <ConfirmDialog triggerLabel="Publish" title={`Publish the ${POLICY_LABELS[type]}`}>
        {(close) => (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              setError(null);
              startTransition(async () => {
                const result = await publishPolicy({ type, title, bodyMarkdown: body, reason });
                if (result.ok) {
                  setTitle('');
                  setBody('');
                  setReason('');
                  setNotice(result.message ?? 'Published.');
                  close();
                  router.refresh();
                } else {
                  setError(result.error.fieldErrors?.[0]?.message ?? result.error.message);
                }
              });
            }}
          >
            <p className="text-sm text-slate-700">
              The text appears on the public page at once and can&apos;t be edited afterwards; to
              change it, publish a new version. The previous version is kept as history.
            </p>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <div className="flex justify-end gap-2">
              <button type="button" className={buttonClass('secondary')} onClick={close}>
                Back
              </button>
              <SubmitButton pending={pending}>Publish now</SubmitButton>
            </div>
          </form>
        )}
      </ConfirmDialog>
    </div>
  );
}
