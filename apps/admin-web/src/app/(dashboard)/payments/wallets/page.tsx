import { formatInr, WALLET_ENTRY_STAFF_LABELS } from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { z } from 'zod';
import { Icon } from '@/components/ui/icons';
import {
  Alert,
  Avatar,
  buttonClass,
  Card,
  cx,
  EmptyState,
  Kpi,
  Note,
  PageHeader,
  Pagination,
  Table,
  Td,
  Th,
  Toolbar,
  toolbarInputClass,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { formatDayIst, formatPhone } from '@/lib/format';
import { walletDetailSchema, walletListSchema } from '@/lib/server/rpc-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { PAYMENTS_DESCRIPTION, PAYMENTS_TITLE, PaymentsTabs } from '../../section-tabs';
import { AdjustWalletButton } from './wallet-forms';

export const metadata: Metadata = { title: 'Wallets' };

const PAGE_SIZE = 25;
const querySchema = z.object({
  q: z.string().trim().max(80).optional().catch(undefined),
  customer: z.uuid().optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
});

/** As on Customers: new customers may not have set a name yet. */
const nameOf = (name: string | null) => name ?? 'Name not given';

/**
 * Payments & refunds › Wallets (ADR-0022 §6; designs m2-admin 22, 23): every customer
 * wallet, highest balance first, and the selected customer's ledger, newest first. The
 * balance is the sum of the ledger and entries are never edited. finance_admin and
 * super_admin add a credit or record a payout, each with a reason (decisions 80–81).
 */
export default async function WalletsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; customer?: string; page?: string }>;
}) {
  await requireCapability('managePayments');
  const query = querySchema.parse(await searchParams);
  const search = query.q || undefined;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_list_wallets', {
    p_search: search,
    p_page: query.page,
    p_page_size: PAGE_SIZE,
  });
  const parsed = walletListSchema.safeParse(data);
  const list = !error && parsed.success ? parsed.data : null;
  const selectedId = query.customer ?? list?.items[0]?.userId;
  const detail = selectedId
    ? await supabase.rpc('admin_get_wallet', { p_user_id: selectedId })
    : null;
  const ledgerParsed = detail ? walletDetailSchema.safeParse(detail.data) : null;
  const ledger = detail && !detail.error && ledgerParsed?.success ? ledgerParsed.data : null;
  const now = new Date();

  const hrefFor = (changes: { page?: number; customer?: string }) => {
    const params = new URLSearchParams();
    if (search) params.set('q', search);
    const page = changes.page ?? query.page;
    if (page > 1) params.set('page', String(page));
    const customer = changes.customer ?? query.customer;
    if (customer) params.set('customer', customer);
    const qs = params.toString();
    return qs ? `/payments/wallets?${qs}` : '/payments/wallets';
  };
  const s = list?.summary;

  return (
    <>
      <PageHeader
        title={PAYMENTS_TITLE}
        breadcrumb={[{ label: 'Finance' }, { label: 'Payments & refunds' }, { label: 'Wallets' }]}
        description={PAYMENTS_DESCRIPTION}
      />
      <PaymentsTabs active="wallets" />
      {s ? (
        <div className="mb-[18px] grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi
            label="Total balance"
            icon="wallet"
            value={formatInr(s.totalBalancePaise)}
            testId="kpi-wallet-total"
            note={`${s.customersWithBalance} ${s.customersWithBalance === 1 ? 'customer' : 'customers'}`}
          />
          <Kpi
            label="Credited this week"
            icon="refresh"
            value={formatInr(s.creditedWeekPaise)}
            note={`${s.cancelledDaysWeek} cancelled milk ${s.cancelledDaysWeek === 1 ? 'day' : 'days'}`}
          />
          <Kpi
            label="Used this week"
            icon="milk"
            value={formatInr(s.usedWeekPaise)}
            note={`On ${s.paymentsWeek} ${s.paymentsWeek === 1 ? 'order or booking' : 'orders and bookings'}`}
          />
          <Kpi
            label="Staff adjustments"
            icon="pencil"
            value={s.adjustmentsMonth}
            note="This month, each with a reason"
          />
        </div>
      ) : null}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_540px]">
        <Card flush title="Customer wallets" description="Highest balance first">
          <form method="get">
            <Toolbar>
              <label className="relative min-w-[220px] flex-1">
                <span className="sr-only">Search wallets</span>
                <Icon
                  name="search"
                  size={16}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3"
                />
                <input
                  name="q"
                  defaultValue={search}
                  maxLength={80}
                  placeholder="Name or phone number"
                  aria-label="Search wallets"
                  className={`${toolbarInputClass} w-full pl-9`}
                />
              </label>
              <button type="submit" className={buttonClass('secondary', undefined, 'sm')}>
                Search
              </button>
              {search ? (
                <Link href="/payments/wallets" className={buttonClass('ghost', undefined, 'sm')}>
                  Clear
                </Link>
              ) : null}
            </Toolbar>
          </form>
          {!list ? (
            <div className="p-4">
              <Alert tone="danger">Wallets could not be loaded. Reload the page.</Alert>
            </div>
          ) : list.items.length === 0 ? (
            <div className="p-4">
              <EmptyState title={search ? 'No wallets found' : 'No wallets yet'}>
                {search
                  ? 'Try a different name or the last digits of the phone number.'
                  : 'A wallet starts with the first credit: a cancelled milk day or a credit from staff.'}
              </EmptyState>
            </div>
          ) : (
            <>
              <Table caption="Customer wallets" bare>
                <thead>
                  <tr>
                    <Th>Customer</Th>
                    <Th className="text-right">Balance</Th>
                    <Th className="text-right">Credited (30 days)</Th>
                    <Th className="text-right">Used (30 days)</Th>
                    <Th>Last entry</Th>
                  </tr>
                </thead>
                <tbody data-testid="wallets">
                  {list.items.map((w) => {
                    const on = w.userId === selectedId;
                    return (
                      <tr key={w.userId} className={cx(on && 'bg-tint')}>
                        <Td>
                          <span className="flex items-center gap-2.5">
                            <Avatar name={w.name ?? '#'} size="sm" />
                            <span className="min-w-0">
                              <Link
                                className="block font-semibold hover:underline"
                                href={hrefFor({ customer: w.userId }) as Route}
                                aria-current={on ? 'true' : undefined}
                              >
                                {nameOf(w.name)}
                              </Link>
                              <small className="block text-[11.5px] text-ink-3">
                                {w.phone ? formatPhone(w.phone) : '—'}
                              </small>
                            </span>
                          </span>
                        </Td>
                        <Td className="text-right font-semibold tabular-nums">
                          {formatInr(w.balancePaise)}
                        </Td>
                        <Td className="text-right tabular-nums">{formatInr(w.credited30Paise)}</Td>
                        <Td className="text-right tabular-nums">{formatInr(w.used30Paise)}</Td>
                        <Td className="text-[12.5px] whitespace-nowrap text-ink-3">
                          {w.lastEntryAt ? formatDayIst(w.lastEntryAt, now) : '—'}
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
              <Pagination
                inCard
                page={list.pagination.page}
                totalPages={list.pagination.totalPages}
                totalItems={list.pagination.totalItems}
                hrefFor={(page) => hrefFor({ page })}
              />
            </>
          )}
        </Card>

        {ledger ? (
          <Card
            flush
            title={`${nameOf(ledger.name)} · ${formatInr(ledger.balancePaise)}`}
            description="Ledger, newest first"
            actions={
              ledger.status === 'deleted' ? null : (
                <AdjustWalletButton
                  userId={ledger.userId}
                  name={nameOf(ledger.name)}
                  balancePaise={ledger.balancePaise}
                  version={ledger.version}
                />
              )
            }
            testId="wallet-ledger"
          >
            {ledger.entries.length === 0 ? (
              <div className="px-[18px] pb-4">
                <EmptyState title="No entries yet" />
              </div>
            ) : (
              <Table caption={`Wallet ledger of ${nameOf(ledger.name)}`} bare>
                <thead>
                  <tr>
                    <Th>When</Th>
                    <Th>Entry</Th>
                    <Th className="text-right">Amount</Th>
                    <Th className="text-right">Balance</Th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.entries.map((e) => (
                    <tr key={e.id}>
                      <Td className="text-[12.5px] whitespace-nowrap text-ink-2">
                        {formatDayIst(e.createdAt, now)}
                      </Td>
                      <Td>
                        <span className="block font-semibold">
                          {WALLET_ENTRY_STAFF_LABELS[e.kind]}
                        </span>
                        <span className="block text-[11.5px] text-ink-3">
                          {[e.orderNumber, e.reason, e.actorName ? `by ${e.actorName}` : null]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </span>
                      </Td>
                      <Td
                        className={cx(
                          'text-right font-semibold whitespace-nowrap tabular-nums',
                          e.amountPaise > 0 && 'text-brand-deep',
                        )}
                      >
                        {e.amountPaise > 0 ? '+' : '−'}
                        {formatInr(Math.abs(e.amountPaise))}
                      </Td>
                      <Td className="text-right whitespace-nowrap tabular-nums">
                        {formatInr(e.balanceAfterPaise)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
            <div className="border-t border-line px-[18px] py-3">
              <Note>
                The balance is the sum of the ledger and entries are never edited. Adjustments need
                the finance or super admin role and a reason.
              </Note>
            </div>
          </Card>
        ) : null}
      </div>

      <div className="mt-4">
        <Note>
          Wallet rules (decisions 81–82): the balance pays for packs and milk, never expires and
          customers can&apos;t withdraw it. When a balance has to be paid out, SAMKRUSHI pays the
          customer outside the app and staff record it as a payout. A customer can&apos;t delete
          their account until the wallet is ₹0.
        </Note>
      </div>
    </>
  );
}
