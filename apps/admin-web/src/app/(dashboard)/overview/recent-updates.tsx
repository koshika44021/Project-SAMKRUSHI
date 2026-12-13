import type { Route } from 'next';
import Link from 'next/link';
import { Avatar, buttonClass, Card } from '@/components/ui/primitives';
import type { RecentUpdate } from '@/lib/server/rpc-schemas';
import { timeAgo } from '../_notifications/rows';
import { updateHref, updateText } from './format';

/**
 * Recent updates (m1 Overview design): who changed what, newest first, for the records the
 * caller's roles can view (ADR-0018 §7). No before or after values.
 */
export function RecentUpdates({
  updates,
  now,
  showAudit,
}: {
  updates: RecentUpdate[] | null;
  now: Date;
  showAudit: boolean;
}) {
  const asOf = now.toISOString();
  return (
    <Card
      flush
      title="Recent updates"
      testId="recent-updates"
      actions={
        showAudit ? (
          <Link href="/audit" className={buttonClass('ghost', undefined, 'sm')}>
            Audit
          </Link>
        ) : null
      }
    >
      {updates === null ? (
        <p className="px-[18px] pb-4 text-[12.5px] text-ink-3">Updates could not be loaded.</p>
      ) : updates.length === 0 ? (
        <p className="px-[18px] pb-4 text-[12.5px] text-ink-3">No recent changes by staff.</p>
      ) : (
        <ul className="pb-1.5">
          {updates.map((u) => {
            const href = updateHref(u);
            const ago = timeAgo(u.at, asOf);
            return (
              <li
                key={u.id}
                className="flex gap-2.5 px-[18px] py-2.5 [&+&]:border-t [&+&]:border-line"
                data-testid="recent-update"
              >
                <Avatar name={u.actorName} tone="light" size="sm" />
                <div className="min-w-0 flex-1 text-[12.5px] leading-[18px]">
                  <b className="font-semibold">{u.actorName}</b> {updateText(u)}
                  {u.label ? (
                    <>
                      {' '}
                      {href ? (
                        <Link className="font-semibold hover:underline" href={href as Route}>
                          {u.label}
                        </Link>
                      ) : (
                        <b className="font-semibold">{u.label}</b>
                      )}
                    </>
                  ) : null}
                  <span className="block text-[11.5px] text-ink-3">
                    {ago === 'now' ? 'Just now' : `${ago} ago`}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
