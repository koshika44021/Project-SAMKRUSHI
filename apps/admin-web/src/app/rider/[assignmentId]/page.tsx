import { formatInr } from '@samkrushi/shared';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { riderDeliveries } from '../data';
import { RiderStop } from './rider-stop';

/** Rider: one stop (design 15) — call, start, delivery code, cash, failed. */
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
  const tel = d.phone.replace(/[^+\d]/g, '');

  return (
    <main className="flex min-h-screen flex-col p-4">
      <div className="mb-4 flex items-center gap-3">
        <Link href="/rider" className="text-2xl leading-none" aria-label="Back to deliveries">
          ‹
        </Link>
        <h1 className="text-lg font-bold">
          Stop {index + 1} · #{d.orderNumber}
        </h1>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-lg font-semibold">{d.customerName}</p>
            <p className="text-sm text-slate-500">
              {d.address.line1}
              {d.address.line2 ? `, ${d.address.line2}` : ''}
              {d.address.landmark ? ` (${d.address.landmark})` : ''}, {d.address.locality},{' '}
              {d.address.city} {d.address.pinCode}
            </p>
          </div>
          <a
            href={`tel:${tel}`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-orange-50 text-orange-700"
            aria-label={`Call ${d.customerName}`}
          >
            ☎
          </a>
        </div>
        <div className="mt-3 flex justify-between border-t border-slate-100 pt-3 text-sm">
          <span className="text-slate-600">{d.itemCount} items</span>
          {d.codDuePaise > 0 ? (
            <span className="font-semibold text-orange-700">
              Collect {formatInr(d.codDuePaise)} cash
            </span>
          ) : (
            <span className="text-slate-600">Paid online</span>
          )}
        </div>
      </section>
      <RiderStop delivery={d} />
    </main>
  );
}
