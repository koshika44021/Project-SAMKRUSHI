'use client';

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { Attention } from '@/lib/server/rpc-schemas';
import { markNotificationsSeen } from './actions';

const POLL_MS = 60_000;

interface AttentionState {
  /** The newest list: from the server render or the last poll. */
  data: Attention | null;
  /** Something arrived that the staff member hasn't seen in the panel yet (the bell's dot). */
  hasUnread: boolean;
  /** The panel already marked this list as seen, so its unread flags are out of date. */
  cleared: boolean;
  /** Fetches the list now; null when it can't be read. */
  refresh: () => Promise<Attention | null>;
  /** Moves the seen bookmark to the list the panel showed. */
  markSeen: (asOf: string) => void;
}

const AttentionContext = createContext<AttentionState | null>(null);

function newer(a: Attention | null, b: Attention | null): Attention | null {
  if (!a) return b;
  if (!b) return a;
  return Date.parse(b.asOf) >= Date.parse(a.asOf) ? b : a;
}

/**
 * Notifications for the bell and the sidebar counts (ADR-0018 §6). Starts from the list the
 * layout read on the server, then polls GET /api/notifications every 60 s while the browser
 * tab is visible, and once more when the tab becomes visible again.
 */
export function AttentionProvider({
  initial,
  children,
}: {
  initial: Attention | null;
  children: ReactNode;
}) {
  const [polled, setPolled] = useState<Attention | null>(null);
  const [seenAsOf, setSeenAsOf] = useState<string | null>(null);
  // A newer server render (for example after an action revalidated the page) wins over an older poll.
  const data = newer(initial, polled);

  const refresh = useCallback(async (): Promise<Attention | null> => {
    try {
      const response = await fetch('/api/notifications', {
        cache: 'no-store',
        headers: { accept: 'application/json' },
      });
      if (!response.ok) return null;
      const next = (await response.json()) as Attention;
      setPolled(next);
      return next;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      timer ??= setInterval(() => void refresh(), POLL_MS);
    };
    const stop = () => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
        start();
      } else {
        stop();
      }
    };
    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refresh]);

  const markSeen = useCallback((asOf: string) => {
    // Optimistic: the dot goes at once. If the call fails, the next poll shows it again.
    setSeenAsOf((previous) =>
      previous && Date.parse(previous) >= Date.parse(asOf) ? previous : asOf,
    );
    void markNotificationsSeen(asOf);
  }, []);

  const cleared =
    data !== null && seenAsOf !== null && Date.parse(data.asOf) <= Date.parse(seenAsOf);
  const hasUnread =
    data !== null && !cleared && (data.unread > 0 || (data.health ?? []).some((h) => h.unread));

  const value = useMemo(
    () => ({ data, hasUnread, cleared, refresh, markSeen }),
    [data, hasUnread, cleared, refresh, markSeen],
  );
  return <AttentionContext.Provider value={value}>{children}</AttentionContext.Provider>;
}

/** The notifications state; null outside the dashboard shell. */
export function useAttention(): AttentionState | null {
  return useContext(AttentionContext);
}
