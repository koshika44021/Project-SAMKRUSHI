import { formatInr } from '@samkrushi/shared';
import type { Route } from 'next';
import Link from 'next/link';
import { getStaffSession } from '@/lib/auth/session';
import { signOut } from '../(auth)/login/actions';
import { riderDeliveries, shortName } from './data';

/** Rider: today's deliveries (design 14). */
export default async function RiderHome() {
  const session = await getStaffSession();
  const deliveries = await riderDeliveries();
  const list = deliveries ?? [];
  const done = list.filter((d) => d.status === 'delivered').length;
  const cod = list.filter((d) => d.codDuePaise > 0 && d.status !== 'delivered');
  const codTotal = cod.reduce((sum, d) => sum + d.codDuePaise, 0);
  const slot = list.find((d) => d.status !== 'delivered')?.slot ?? list[0]?.slot;

  return (
    <main>
      <header className="bg-gradient-to-br from-orange-500 to-orange-700 px-5 pt-6 pb-5 text-white">
        <div className="flex items-center justify-between">
          <p className="text-sm opacity-90">Rider · {session?.fullName}</p>
          <form action={signOut}>
            <button type="submit" className="text-xs underline opacity-90">
              Sign out
            </button>
          </form>
        </div>
        <h1 className="mt-1 text-2xl font-bold">
          {slot ? `Deliveries, ${slot.replace('-', '–')}` : 'Deliveries'}
        </h1>
        <div className="mt-3 flex justify-between text-sm">
          <span>
            {done} of {list.length} delivered
          </span>
          {cod.length ? (
            <span>
              {cod.length} COD · {formatInr(codTotal)}
            </span>
          ) : null}
        </div>
        <div className="mt-2 h-2 rounded-full bg-white/30">
          <div
            className="h-2 rounded-full bg-white"
            style={{ width: `${list.length ? (done / list.length) * 100 : 0}%` }}
          />
        </div>
      </header>
      {deliveries === null ? (
        <p className="p-5 text-sm text-red-700">
          Your deliveries could not be loaded. Pull to refresh.
        </p>
      ) : list.length === 0 ? (
        <p className="p-5 text-sm text-slate-600">No deliveries assigned to you right now.</p>
      ) : (
        <ol className="space-y-3 p-4" data-testid="rider-deliveries">
          {list.map((d, index) => {
            const finished = d.status === 'delivered' || d.status === 'failed';
            return (
              <li key={d.assignmentId}>
                <Link
                  href={`/rider/${d.assignmentId}` as Route}
                  className={`flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 ${finished ? 'opacity-60' : ''}`}
                  data-testid={`rider-stop-${d.orderNumber}`}
                >
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                      d.status === 'delivered'
                        ? 'bg-orange-300 text-white'
                        : 'bg-orange-50 text-orange-700'
                    }`}
                  >
                    {d.status === 'delivered' ? '✓' : d.status === 'failed' ? '!' : index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">
                      {shortName(d.customerName)}{' '}
                      <span className="text-sm font-normal text-slate-500">#{d.orderNumber}</span>
                    </span>
                    <span className="block truncate text-sm text-slate-500">
                      {d.address.line1}, {d.address.locality}
                    </span>
                    {d.codDuePaise > 0 && !finished ? (
                      <span className="mt-1 inline-block rounded-full border border-slate-300 px-2 py-0.5 text-xs font-semibold">
                        Collect {formatInr(d.codDuePaise)} cash
                      </span>
                    ) : null}
                    {d.status === 'failed' ? (
                      <span className="block text-xs text-red-700">{d.failedReason}</span>
                    ) : null}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </main>
  );
}
