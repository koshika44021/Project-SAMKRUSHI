'use client';

import { useState } from 'react';
import { Drawer } from '@/components/ui/client';
import { Icon } from '@/components/ui/icons';
import { Note, Who } from '@/components/ui/primitives';

export type AuditField = { field: string; before: string | null; after: string | null };

export type AuditEvent = {
  action: string;
  title: string;
  when: string;
  requestId: string | null;
  actorName: string;
  actorSub: string;
  reason: string | null;
  fields: AuditField[];
};

/** The action as the design's monospace pill. */
export function ActionPill({ action }: { action: string }) {
  return (
    <span className="inline-flex h-[22px] items-center rounded-full bg-surface px-2.5 font-mono text-[11.5px] text-ink-2">
      {action}
    </span>
  );
}

/** Event detail drawer (m1 design 19): who, why and the fields that changed. */
export function AuditEventDetail({ event }: { event: AuditEvent }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Details of ${event.action} on ${event.title}`}
        className="flex size-8 items-center justify-center rounded-lg text-ink-3 hover:bg-surface hover:text-ink"
      >
        <Icon name="chevronRight" size={16} />
      </button>
      <Drawer
        title={event.title}
        description={
          <>
            {event.when} IST{event.requestId ? ` · request ${event.requestId}` : ''}
          </>
        }
        open={open}
        onClose={() => setOpen(false)}
      >
        <ActionPill action={event.action} />
        <Who name={event.actorName} sub={event.actorSub} />
        {event.reason ? (
          <Note icon="message">
            <b className="font-semibold">Reason:</b> {event.reason}
          </Note>
        ) : null}
        {event.fields.length ? (
          <div>
            <div className="grid grid-cols-[120px_1fr_1fr] gap-2 text-[11px] font-semibold tracking-[0.6px] text-ink-3">
              <span>FIELD</span>
              <span>BEFORE</span>
              <span>AFTER</span>
            </div>
            {event.fields.map((f) => (
              <div
                key={f.field}
                className="grid grid-cols-[120px_1fr_1fr] gap-2 border-b border-line py-2 text-[12.5px]"
              >
                <span className="break-all text-ink-2">{f.field}</span>
                <span className="rounded-md bg-surface px-2 py-[3px] break-all text-ink/55 line-through">
                  {f.before ?? '—'}
                </span>
                <span className="rounded-md bg-tint-2 px-2 py-[3px] font-semibold break-all text-brand-deep">
                  {f.after ?? '—'}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[12.5px] text-ink-2">No field values were recorded for this event.</p>
        )}
        <div className="flex items-start gap-2.5 rounded-xl bg-surface px-3.5 py-3 text-[12.5px] leading-[18px] text-ink-2">
          <Icon name="lock" size={17} className="mt-px text-ink/50" />
          Phone numbers and private keys are redacted in audit snapshots.
        </div>
      </Drawer>
    </>
  );
}
