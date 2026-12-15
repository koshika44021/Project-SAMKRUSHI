import { formatInr, type RiderDelivery } from '@samkrushi/shared';
import type { Route } from 'next';
import Link from 'next/link';
import { Icon } from '@/components/ui/icons';
import { PackChip } from '@/components/ui/marks';
import { cx, ProgressBar } from '@/components/ui/primitives';
import { getStaffSession } from '@/lib/auth/session';
import { signOut } from '../(auth)/login/actions';
import { deliveryWindowLabel, riderDeliveries, shortName, telHref } from './data';

const finished = (d: RiderDelivery) => d.status === 'delivered' || d.status === 'failed';

/** Rider: today's deliveries (m1 design 14, with the m2 outline on the current stop). */
export default async function RiderHome() {
  const session = await getStaffSession();
  const deliveries = await riderDeliveries();
  const list = deliveries ?? [];
  const done = list.filter((d) => d.status === 'delivered').length;
  const cod = list.filter((d) => d.codDuePaise > 0 && d.status !== 'delivered');
  const codTotal = cod.reduce((sum, d) => sum + d.codDuePaise, 0);
  // Orders from before packs count as one pack (design m2-admin 10).
  const packs = list.reduce((sum, d) => sum + Math.max(d.packs.length, 1), 0);
  // The stop on the road, else the next one to start.
  const current =
    list.find((d) => d.status === 'out_for_delivery') ?? list.find((d) => d.status === 'assigned');
  const heading = current ?? list[0];

  return (
    <main>
      <header className="bg-[linear-gradient(160deg,#f98029,#cf490c)] px-[18px] pt-5 pb-[18px] text-white">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs opacity-90">Rider · {session?.fullName}</p>
          <form action={signOut}>
            <button
              type="submit"
              aria-label="Sign out"
              title="Sign out"
              className="-mr-1.5 flex size-8 items-center justify-center rounded-lg text-white/90 hover:bg-white/15"
            >
              <Icon name="logout" size={17} />
            </button>
          </form>
        </div>
        <h1 className="text-[21px] leading-7 font-bold">
          {heading ? deliveryWindowLabel(heading) : 'Deliveries'}
        </h1>
        <div className="mt-3 flex justify-between gap-3 text-xs">
          <span>
            {done} of {list.length} delivered
          </span>
          <span data-testid="rider-pack-count">
            {packs} {packs === 1 ? 'pack' : 'packs'}
            {cod.length ? ` · ${cod.length} COD · ${formatInr(codTotal)}` : ''}
          </span>
        </div>
        <div className="mt-1.5">
          <ProgressBar
            tone="light"
            value={list.length ? (done / list.length) * 100 : 0}
            label={`${done} of ${list.length} delivered`}
          />
        </div>
      </header>
      {deliveries === null ? (
        <p className="p-5 text-sm text-brand-deep">
          Your deliveries could not be loaded. Pull to refresh.
        </p>
      ) : list.length === 0 ? (
        <p className="p-5 text-sm text-ink-2">No deliveries assigned to you right now.</p>
      ) : (
        <ol className="flex flex-col gap-2.5 p-3" data-testid="rider-deliveries">
          {list.map((d, index) => {
            const delivered = d.status === 'delivered';
            const failed = d.status === 'failed';
            const name = shortName(d.customerName);
            return (
              <li
                key={d.assignmentId}
                className={cx(
                  'flex items-center gap-3 rounded-2xl bg-white px-3.5 py-3',
                  d.assignmentId === current?.assignmentId
                    ? 'border-2 border-brand'
                    : 'border border-line',
                  finished(d) && 'opacity-55',
                )}
              >
                <Link
                  href={`/rider/${d.assignmentId}` as Route}
                  className="flex min-w-0 flex-1 items-center gap-3"
                  data-testid={`rider-stop-${d.orderNumber}`}
                >
                  <span
                    className={cx(
                      'flex size-8 shrink-0 items-center justify-center rounded-full text-[13px] font-bold',
                      delivered
                        ? 'bg-brand text-white'
                        : failed
                          ? 'bg-ink text-white'
                          : 'bg-tint text-brand-deep',
                    )}
                  >
                    {delivered ? (
                      <Icon name="check" size={16} strokeWidth={3} label="Delivered" />
                    ) : failed ? (
                      <Icon name="x" size={16} strokeWidth={3} label="Not delivered" />
                    ) : (
                      index + 1
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">
                      {name}{' '}
                      <span className="text-[11.5px] font-medium text-ink-3">#{d.orderNumber}</span>
                    </span>
                    <span className="block truncate text-xs text-ink-3">
                      {d.address.line1}, {d.address.locality}
                    </span>
                    {d.packs.length ? (
                      <span className="mt-1 flex flex-wrap gap-1">
                        {d.packs.map((p) => (
                          <PackChip
                            key={p.packType}
                            name={p.name.replace(/ pack$/, '')}
                            count={p.itemCount}
                          />
                        ))}
                      </span>
                    ) : null}
                    {d.codDuePaise > 0 && !finished(d) ? (
                      <span className="mt-1 inline-flex h-5 items-center rounded-full border border-line-2 bg-white px-2 text-[10.5px] font-semibold">
                        Collect {formatInr(d.codDuePaise)} cash
                      </span>
                    ) : null}
                    {failed ? (
                      <span className="mt-0.5 block text-xs text-brand-deep">{d.failedReason}</span>
                    ) : null}
                  </span>
                </Link>
                <a
                  href={telHref(d.phone)}
                  aria-label={`Call ${name}`}
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-tint text-brand-deep"
                >
                  <Icon name="phone" size={16} />
                </a>
              </li>
            );
          })}
        </ol>
      )}
    </main>
  );
}
