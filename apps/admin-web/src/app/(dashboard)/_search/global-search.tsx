'use client';

import { formatBusinessDate, formatInr, isMilkBaseUnit } from '@samkrushi/shared';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { type KeyboardEvent, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { Icon, type IconName } from '@/components/ui/icons';
import { cx } from '@/components/ui/primitives';
import type { AdminSearchResult } from '@/lib/server/rpc-schemas';
import { searchAdmin } from './actions';

type Group = 'customers' | 'orders' | 'farmers' | 'products';

interface Row {
  key: string;
  group: Group;
  href: string;
  icon: IconName;
  title: string;
  sub: string;
  meta?: string;
}

const GROUPS: { key: Group; label: string }[] = [
  { key: 'customers', label: 'Customers' },
  { key: 'orders', label: 'Orders' },
  { key: 'farmers', label: 'Farmers' },
  { key: 'products', label: 'Products' },
];

function toRows(result: AdminSearchResult): Row[] {
  const rows: Row[] = [];
  for (const c of result.customers ?? []) {
    rows.push({
      key: `c-${c.id}`,
      group: 'customers',
      href: `/customers/${c.id}`,
      icon: 'user',
      title: c.name ?? 'Customer',
      sub: c.phone ?? '',
    });
  }
  for (const o of result.orders ?? []) {
    rows.push({
      key: `o-${o.id}`,
      group: 'orders',
      href: `/orders/${o.id}`,
      icon: 'cart',
      title: o.orderNumber,
      sub: [o.customerName, `Delivery ${formatBusinessDate(o.deliveryDate)}`]
        .filter(Boolean)
        .join(' · '),
      meta: formatInr(o.totalPaise),
    });
  }
  for (const f of result.farmers ?? []) {
    rows.push({
      key: `f-${f.id}`,
      group: 'farmers',
      href: `/farmers/${f.id}`,
      icon: 'sprout',
      title: f.name,
      sub: [f.code, f.phone, f.location].filter(Boolean).join(' · '),
    });
  }
  for (const p of result.products ?? []) {
    rows.push({
      key: `p-${p.id}`,
      group: 'products',
      // Milk (the only product measured in ml) lives on Milk › Products & limits.
      href: isMilkBaseUnit(p.baseUnit) ? '/milk/products' : `/availability?product=${p.id}`,
      icon: isMilkBaseUnit(p.baseUnit) ? 'milk' : 'leaf',
      title: p.name,
      sub: [p.code, p.localName, p.baseUnit].filter(Boolean).join(' · '),
      meta: p.isActive ? undefined : 'Inactive',
    });
  }
  return rows;
}

/**
 * Header search field and the Ctrl K overlay (m2 design "Global search"). Results come
 * from the role-aware admin_search RPC; groups the caller may not see are never shown.
 */
export function GlobalSearch() {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<AdminSearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Group | 'all'>('all');
  const [active, setActive] = useState(0);
  const [pending, startTransition] = useTransition();

  // Ctrl K / Cmd K opens the overlay from anywhere in the dashboard.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      inputRef.current?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Debounced search; a newer request makes older answers stale.
  useEffect(() => {
    if (!open) return;
    const text = query.trim();
    if (text.length < 2) return;
    const id = ++requestRef.current;
    const timer = setTimeout(() => {
      startTransition(async () => {
        const response = await searchAdmin(text);
        if (id !== requestRef.current) return;
        if (response.ok) {
          setResult(response.data);
          setError(null);
        } else {
          setError(response.error.message);
        }
        setActive(0);
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [open, query]);

  const short = query.trim().length < 2;
  const allRows = useMemo(() => (result && !short ? toRows(result) : []), [result, short]);
  const visibleGroups = GROUPS.filter((g) => result && result[g.key] !== null);
  const rows = tab === 'all' ? allRows : allRows.filter((row) => row.group === tab);

  const close = () => {
    setOpen(false);
    setQuery('');
    setResult(null);
    setError(null);
    setTab('all');
  };
  const go = (row: Row | undefined) => {
    if (!row) return;
    close();
    router.push(row.href as Route);
  };
  const onInputKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((i) => Math.min(i + 1, Math.max(rows.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      go(rows[active]);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-10 w-[380px] max-w-full min-w-0 items-center gap-2.5 rounded-xl bg-surface px-3.5 text-left text-[13px] text-ink-3 hover:text-ink-2"
        aria-haspopup="dialog"
        data-testid="global-search-open"
      >
        <Icon name="search" size={17} />
        <span className="min-w-0 flex-1 truncate">Search farmers, products, orders…</span>
        <kbd className="hidden rounded-md border border-line-2 bg-white px-1.5 text-[11px] text-ink-2 sm:inline">
          Ctrl K
        </kbd>
      </button>

      <dialog
        ref={dialogRef}
        aria-label="Search"
        onClose={close}
        onClick={(event) => {
          if (event.target === dialogRef.current) close();
        }}
        className="mx-auto mt-[84px] w-full max-w-[720px] overflow-hidden rounded-[18px] p-0 shadow-[0_30px_80px_rgba(0,0,0,0.25)] backdrop:bg-black/40"
      >
        <div className="flex h-[60px] items-center gap-3 border-b border-line px-5">
          <Icon name="search" size={20} className="text-ink-3" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKey}
            maxLength={80}
            placeholder="Search by name, code, order number or phone"
            aria-label="Search"
            className="min-w-0 flex-1 bg-transparent text-base font-medium text-ink outline-none placeholder:font-normal placeholder:text-ink-3"
          />
          <kbd className="rounded-md border border-line-2 bg-white px-1.5 text-[11px] text-ink-2">
            Esc
          </kbd>
        </div>

        {result && !short ? (
          <div
            className="flex gap-1 overflow-x-auto border-b border-line px-3.5 pt-1.5"
            role="tablist"
            aria-label="Result groups"
          >
            {[{ key: 'all' as const, label: 'All' }, ...visibleGroups].map((g) => {
              const count =
                g.key === 'all'
                  ? allRows.length
                  : allRows.filter((row) => row.group === g.key).length;
              const on = tab === g.key;
              return (
                <button
                  key={g.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => {
                    setTab(g.key);
                    setActive(0);
                  }}
                  className={cx(
                    'relative px-2.5 py-2 text-[12.5px]',
                    on
                      ? 'font-semibold text-ink after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-sm after:bg-brand'
                      : 'font-medium text-ink-2',
                  )}
                >
                  {g.label}
                  <em className="ml-1 text-[11px] text-ink-3 not-italic">{count}</em>
                </button>
              );
            })}
          </div>
        ) : null}

        <div
          className="max-h-[420px] overflow-y-auto px-2.5 pt-1 pb-2.5"
          data-testid="global-search-results"
        >
          {short ? (
            <p className="px-2.5 py-6 text-center text-[12.5px] text-ink-3">
              Type at least 2 characters.
            </p>
          ) : error ? (
            <p role="alert" className="px-2.5 py-6 text-center text-[12.5px] text-brand-deep">
              {error}
            </p>
          ) : !result ? (
            <p className="px-2.5 py-6 text-center text-[12.5px] text-ink-3">Searching…</p>
          ) : rows.length === 0 ? (
            <p className="px-2.5 py-6 text-center text-[12.5px] text-ink-3">
              {pending ? 'Searching…' : 'No matches.'}
            </p>
          ) : (
            (tab === 'all' ? visibleGroups : visibleGroups.filter((g) => g.key === tab)).map(
              (g) => {
                const groupRows = rows.filter((row) => row.group === g.key);
                if (groupRows.length === 0) return null;
                return (
                  <div key={g.key}>
                    <p className="px-2.5 pt-3 pb-1.5 text-[10.5px] font-semibold tracking-[1px] text-ink-3 uppercase">
                      {g.label}
                    </p>
                    {groupRows.map((row) => {
                      const index = rows.indexOf(row);
                      return (
                        <a
                          key={row.key}
                          href={row.href}
                          onClick={(event) => {
                            event.preventDefault();
                            go(row);
                          }}
                          onMouseEnter={() => setActive(index)}
                          className={cx(
                            'flex items-center gap-3 rounded-xl px-2.5 py-2',
                            index === active ? 'bg-tint' : 'hover:bg-surface',
                          )}
                        >
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-tint text-brand-deep">
                            <Icon name={row.icon} size={17} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <b className="block truncate text-[13.5px] font-semibold text-ink">
                              {row.title}
                            </b>
                            <small className="block truncate text-xs text-ink-3">{row.sub}</small>
                          </span>
                          {row.meta ? (
                            <span className="shrink-0 text-[12.5px] font-medium text-ink-2">
                              {row.meta}
                            </span>
                          ) : null}
                        </a>
                      );
                    })}
                  </div>
                );
              },
            )
          )}
        </div>

        <div className="flex justify-between border-t border-line bg-surface px-5 py-3 text-[11.5px] text-ink-3">
          <span>↑ ↓ to move · Enter to open · Esc to close</span>
          <span>Results follow your role</span>
        </div>
      </dialog>
    </>
  );
}
