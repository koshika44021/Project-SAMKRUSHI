import { formatInr } from '@samkrushi/shared';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/ui/icons';
import { formatDayIst } from '@/lib/format';
import { riderDeliveries, shortName, telHref } from '../data';
import { RiderStop } from './rider-stop';

/** Rider: one stop (m1 design 15) — call, start, delivery code, cash, failed. */
export default async function RiderStopPage({
  params,
}: {
  params: Promise<{ assignmentId: string }>;
}) {
  const { assignmentId } = await params;
  const list = (await riderDeliveries()) ?? [];
  const index = list.findIndex((d) => d.assignmentId === assignmentId);
  const d = list[index];
  if (!d) notFound();
  const name = shortName(d.customerName);

  return (
    <main className="flex min-h-screen flex-col bg-paper">
      <div className="flex items-center gap-1.5 px-2.5 pt-4 pb-1.5">
        <Link
          href="/rider"
          aria-label="Back to deliveries"
          className="flex size-9 items-center justify-center rounded-lg hover:bg-surface"
        >
          <Icon name="chevronLeft" size={22} />
        </Link>
        <h1 className="text-base font-bold">
          Stop {index + 1} · #{d.orderNumber}
        </h1>
      </div>
      <div className="flex flex-1 flex-col gap-3 px-4 pt-2 pb-5">
        <section className="rounded-2xl border border-line bg-white p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[15px] font-bold">{name}</p>
              <p className="mt-0.5 text-xs leading-[18px] text-ink-3">
                {d.address.line1}
                {d.address.line2 ? `, ${d.address.line2}` : ''}
                {d.address.landmark ? ` (${d.address.landmark})` : ''}, {d.address.locality},{' '}
                {d.address.city} {d.address.pinCode}
              </p>
            </div>
            <a
              href={telHref(d.phone)}
              aria-label={`Call ${name}`}
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-tint text-brand-deep"
            >
              <Icon name="phone" size={17} />
            </a>
          </div>
          <div className="my-3 h-px bg-line" />
          {d.packs.length ? (
            // Hand over every pack of the order (ADR-0021 §6).
            <p className="mb-2 text-[13px] text-ink-2" data-testid="rider-stop-packs">
              {d.packs.length} {d.packs.length === 1 ? 'pack' : 'packs'}:{' '}
              {d.packs.map((p) => p.name).join(', ')}
            </p>
          ) : null}
          <div className="flex justify-between gap-3 text-[13px]">
            <span className="text-ink-2">
              {d.itemCount} {d.itemCount === 1 ? 'item' : 'items'}
            </span>
            {d.codDuePaise > 0 ? (
              <b className="font-bold text-brand-deep">Collect {formatInr(d.codDuePaise)} cash</b>
            ) : (
              <span className="text-ink-2">Paid online</span>
            )}
          </div>
        </section>
        <RiderStop
          delivery={d}
          deliveredLabel={d.deliveredAt ? formatDayIst(d.deliveredAt, new Date()) : null}
        />
      </div>
    </main>
  );
}
