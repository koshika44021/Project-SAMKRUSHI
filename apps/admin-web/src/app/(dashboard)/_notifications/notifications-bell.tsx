'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/icons';
import { cx } from '@/components/ui/primitives';
import { useAttention } from './attention-provider';
import { type NotificationRow, toRows } from './rows';

type View = 'unread' | 'all';

function unreadKeys(rows: NotificationRow[]): Set<string> {
  return new Set(rows.filter((row) => row.unread).map((row) => row.key));
}

/**
 * Header bell and the notifications panel (m2 design "Notifications"; ADR-0018 §6). Opening
 * the panel reads the list again, keeps the new items marked for as long as it stays open and
 * moves the seen bookmark, so the dot on the bell goes. Each row links to where staff act.
 */
export function NotificationsBell() {
  const attention = useAttention();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>('all');
  // Rows that were new when the panel opened; they keep their dot until it closes.
  const [highlight, setHighlight] = useState<ReadonlySet<string>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(false);

  const close = useCallback(() => {
    openRef.current = false;
    setOpen(false);
    setHighlight(new Set());
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  if (!attention) return null;
  const { data, hasUnread, cleared, refresh, markSeen } = attention;

  const rows = (data ? toRows(data) : []).map((row) => ({
    ...row,
    unread: highlight.has(row.key) || (row.unread && !cleared),
  }));
  const unreadRows = rows.filter((row) => row.unread);
  const list = view === 'unread' ? unreadRows : rows;

  const openPanel = async () => {
    openRef.current = true;
    setOpen(true);
    setLoading(true);
    const fresh = await refresh();
    setLoading(false);
    const current = fresh ?? data;
    if (!openRef.current || !current) return;
    const keys = fresh ? unreadKeys(toRows(fresh)) : cleared ? new Set<string>() : unreadKeys(rows);
    setHighlight(keys);
    setView(keys.size > 0 ? 'unread' : 'all');
    if (keys.size > 0) markSeen(current.asOf);
  };

  const markAllRead = () => {
    setHighlight(new Set());
    setView('all');
    if (data) markSeen(data.asOf);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={hasUnread ? 'Notifications, new items' : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-testid="notifications-open"
        onClick={() => (open ? close() : void openPanel())}
        className="relative flex size-10 items-center justify-center rounded-xl border border-line bg-white text-ink hover:bg-surface"
      >
        <Icon name="bell" size={18} />
        {hasUnread ? (
          <span
            data-testid="notifications-dot"
            className="absolute top-2 right-[9px] size-2 rounded-full border-2 border-white bg-brand-deep"
          />
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Notifications"
          data-testid="notifications-panel"
          className="absolute top-[60px] right-0 z-30 w-[400px] overflow-hidden rounded-2xl border border-line bg-white shadow-[0_24px_60px_rgba(0,0,0,0.2)] max-sm:fixed max-sm:inset-x-3 max-sm:top-[76px] max-sm:w-auto"
        >
          <div className="flex items-center justify-between px-4 pt-4 pb-2.5">
            <p className="text-[15px] font-semibold text-ink">Notifications</p>
            <button
              type="button"
              onClick={markAllRead}
              disabled={unreadRows.length === 0 && !hasUnread}
              className="text-[12.5px] font-semibold text-brand-deep hover:underline disabled:text-ink-3 disabled:no-underline"
            >
              Mark all as read
            </button>
          </div>
          <div className="px-4 pb-2.5">
            <div
              role="group"
              aria-label="Show"
              className="inline-flex gap-0.5 rounded-[11px] bg-surface p-[3px]"
            >
              {(
                [
                  ['unread', `Unread · ${unreadRows.length}`],
                  ['all', 'All'],
                ] as const
              ).map(([key, text]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={view === key}
                  onClick={() => setView(key)}
                  className={cx(
                    'rounded-lg px-3 py-1.5 text-[12.5px]',
                    view === key
                      ? 'bg-white font-semibold text-ink shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                      : 'font-medium text-ink-2 hover:text-ink',
                  )}
                >
                  {text}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[420px] overflow-y-auto" data-testid="notifications-list">
            {!data ? (
              <p className="border-t border-line px-4 py-6 text-center text-[12.5px] text-ink-3">
                {loading ? 'Loading…' : 'Notifications could not be loaded. Try again later.'}
              </p>
            ) : list.length === 0 ? (
              <p className="border-t border-line px-4 py-6 text-center text-[12.5px] text-ink-3">
                {view === 'unread' ? 'You’re all caught up.' : 'Nothing needs your attention.'}
              </p>
            ) : (
              list.map((row) => (
                <Link
                  key={row.key}
                  href={row.href as Route}
                  onClick={close}
                  data-testid="notification-row"
                  data-unread={row.unread ? 'true' : 'false'}
                  className="flex items-start gap-3 border-t border-line px-4 py-3 hover:bg-surface"
                >
                  {row.unread ? (
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" />
                  ) : (
                    <span className="w-2 shrink-0" />
                  )}
                  <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-tint text-brand-deep">
                    <Icon name={row.icon} size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <b className="block text-[13px] font-semibold text-ink">
                      {row.unread ? <span className="sr-only">New: </span> : null}
                      {row.title}
                    </b>
                    <small className="block text-xs leading-[17px] text-ink-2">{row.detail}</small>
                  </span>
                  {row.severity ? (
                    <span
                      className={cx(
                        'text-[11.5px] font-semibold whitespace-nowrap',
                        row.severity === 'critical' ? 'text-brand-deep' : 'text-ink-2',
                      )}
                    >
                      {row.severity === 'critical' ? 'Critical' : 'Warning'}
                    </span>
                  ) : (
                    <span className="text-[11.5px] whitespace-nowrap text-ink-3">{row.when}</span>
                  )}
                </Link>
              ))
            )}
          </div>

          <p className="border-t border-line bg-surface px-4 py-3 text-[11.5px] text-ink-3">
            You only get notifications for pages your roles can open. Each one links to the place
            where you act.
          </p>
        </div>
      ) : null}
    </div>
  );
}
