'use client';

import {
  SUPPORT_STAFF_STATUS_LABELS,
  SUPPORT_TICKET_STATUSES,
  type SupportTicketStatus,
} from '@samkrushi/shared';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { SubmitButton } from '@/components/ui/client';
import { Alert, buttonClass, cx, inputClass } from '@/components/ui/primitives';
import { replyToTicket, updateTicket } from './actions';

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

/** Reply to the customer or add an internal note (design 17). */
export function ReplyBox({ ticketId, closed }: { ticketId: string; closed: boolean }) {
  const { pending, error, notice, run } = useRunner();
  const [internal, setInternal] = useState(closed);
  const [body, setBody] = useState('');
  return (
    <form
      className="space-y-2 border-t border-slate-200 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () => replyToTicket({ ticketId, body, internal }),
          () => setBody(''),
        );
      }}
    >
      <div
        className="inline-flex rounded-md bg-slate-100 p-0.5 text-sm"
        role="tablist"
        aria-label="Message type"
      >
        {[
          { value: false, label: 'Reply to customer' },
          { value: true, label: 'Internal note' },
        ].map((tab) => (
          <button
            key={tab.label}
            type="button"
            role="tab"
            aria-selected={internal === tab.value}
            disabled={closed && !tab.value}
            onClick={() => setInternal(tab.value)}
            className={cx(
              'rounded px-3 py-1',
              internal === tab.value ? 'bg-white font-medium shadow-xs' : 'text-slate-600',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <textarea
        aria-label={internal ? 'Internal note' : 'Reply to the customer'}
        className={cx(inputClass, internal ? 'border-dashed border-amber-400 bg-amber-50' : '')}
        rows={3}
        placeholder={internal ? 'Only staff see this note' : 'Write a reply…'}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        data-testid="support-reply-body"
      />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {notice ? (
        <p className="text-sm text-emerald-700" data-testid="support-notice">
          {notice}
        </p>
      ) : null}
      <div className="flex justify-end">
        <SubmitButton pending={pending}>{internal ? 'Add note' : 'Send reply'}</SubmitButton>
      </div>
    </form>
  );
}

export function TicketControls({
  ticketId,
  version,
  status,
  assignedTo,
  agents,
}: {
  ticketId: string;
  version: number;
  status: SupportTicketStatus;
  assignedTo: string | null;
  agents: { userId: string; name: string }[];
}) {
  const { pending, error, run } = useRunner();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor={`status-${ticketId}`}>
        Status
      </label>
      <select
        id={`status-${ticketId}`}
        className={cx(inputClass, 'w-auto')}
        value={status}
        disabled={pending}
        onChange={(event) =>
          run(() =>
            updateTicket({
              ticketId,
              expectedVersion: version,
              status: event.target.value as SupportTicketStatus,
            }),
          )
        }
        data-testid="support-status"
      >
        {SUPPORT_TICKET_STATUSES.map((s) => (
          <option key={s} value={s}>
            {SUPPORT_STAFF_STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor={`assignee-${ticketId}`}>
        Assigned to
      </label>
      <select
        id={`assignee-${ticketId}`}
        className={cx(inputClass, 'w-auto')}
        value={assignedTo ?? ''}
        disabled={pending}
        onChange={(event) =>
          run(() =>
            updateTicket({
              ticketId,
              expectedVersion: version,
              assignee: event.target.value || null,
            }),
          )
        }
      >
        <option value="">Unassigned</option>
        {agents.map((a) => (
          <option key={a.userId} value={a.userId}>
            {a.name}
          </option>
        ))}
      </select>
      {status !== 'resolved' && status !== 'closed' ? (
        <button
          type="button"
          className={buttonClass('primary')}
          disabled={pending}
          onClick={() =>
            run(() => updateTicket({ ticketId, expectedVersion: version, status: 'resolved' }))
          }
        >
          Resolve
        </button>
      ) : null}
      {error ? <span className="text-xs text-red-700">{error}</span> : null}
    </div>
  );
}
