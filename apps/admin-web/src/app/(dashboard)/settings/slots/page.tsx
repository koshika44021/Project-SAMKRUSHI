import { addBusinessDays, businessDateSchema, formatBusinessDate } from '@samkrushi/shared';
import type { Metadata } from 'next';
import { z } from 'zod';
import {
  Alert,
  Badge,
  buttonClass,
  Card,
  EmptyState,
  Note,
  ProgressBar,
  Segmented,
  Table,
  Td,
  Th,
  toolbarInputClass,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { resolveBusinessDate } from '@/lib/server/business-date';
import { type DeliverySlotList, deliverySlotListSchema } from '@/lib/server/rpc-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { SlotDrawer } from './slot-drawer';

export const metadata: Metadata = { title: 'Delivery slots' };

const TIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'UTC',
  hour: 'numeric',
  minute: '2-digit',
});
const SHORT_DAY = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const IST_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
const IST_TIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
});

/** "06:00:00" → "6:00 am" (wall-clock time, no zone shift). */
const wallClock = (time: string) => TIME.format(new Date(`1970-01-01T${time.slice(0, 5)}:00Z`));
const dayLabel = (date: string) => SHORT_DAY.format(new Date(`${date}T00:00:00Z`));

/** "11:00 pm, day before", "4:00 am, same day", or the full IST date and time. */
function cutoffLabel(cutoffAt: string, slotDate: string): string {
  const at = new Date(cutoffAt);
  const day = IST_DAY.format(at);
  const time = IST_TIME.format(at);
  if (day === slotDate) return `${time}, same day`;
  if (day === addBusinessDays(slotDate, -1)) return `${time}, day before`;
  return `${dayLabel(day)}, ${time}`;
}

const STATE_LABELS = { available: 'Open', full: 'Full', closed: 'Closed' } as const;
const STATE_TONES = { available: 'success', full: 'warning', closed: 'neutral' } as const;

/**
 * Delivery slots (m1 Settings design; ADR-0018 §8): one zone's slots for one delivery date,
 * with booked places. super_admin and operations add and change slots with a reason; slots
 * are closed, never deleted.
 */
export default async function DeliverySlotsPage({
  searchParams,
}: {
  searchParams: Promise<{ zone?: string; date?: string }>;
}) {
  await requireCapability('manageDeliverySettings');
  const raw = await searchParams;
  const { today } = resolveBusinessDate(undefined);
  const date = businessDateSchema.safeParse(raw.date).success
    ? (raw.date as string)
    : addBusinessDays(today, 1);
  const requestedZone = z.uuid().safeParse(raw.zone).success ? (raw.zone as string) : null;

  const supabase = await createSupabaseServerClient();
  const load = async (zoneId: string | null): Promise<DeliverySlotList | null> => {
    const { data, error } = await supabase.rpc('admin_list_delivery_slots', {
      p_zone_id: zoneId as string,
      p_from: date,
      p_to: date,
    });
    const parsed = deliverySlotListSchema.safeParse(data);
    return error || !parsed.success ? null : parsed.data;
  };
  let list = await load(requestedZone);
  // The requested zone, else the first active one, else the first paused one.
  const zone =
    list?.zones.find((z) => z.id === requestedZone) ??
    list?.zones.find((z) => z.status === 'active') ??
    list?.zones[0];
  if (list && zone && zone.id !== requestedZone) list = await load(zone.id);

  const hrefFor = (changes: { zone?: string; date?: string }) => {
    const params = new URLSearchParams();
    const zoneId = changes.zone ?? zone?.id;
    if (zoneId) params.set('zone', zoneId);
    params.set('date', changes.date ?? date);
    return `/settings/slots?${params.toString()}`;
  };
  const days = Array.from({ length: 7 }, (_, i) => addBusinessDays(today, i));
  if (!days.includes(date)) days.push(date);
  const editable = date >= today;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-ink">Delivery slots</h2>
          <p className="text-[12.5px] text-ink-2">
            Customers choose a slot at checkout and can order until its cutoff. Times are IST.
          </p>
        </div>
        {list && list.zones.length > 1 ? (
          <form method="get" className="flex items-center gap-2">
            <input type="hidden" name="date" value={date} />
            <label htmlFor="slot-zone" className="text-[12.5px] font-medium text-ink-2">
              Zone
            </label>
            <select
              id="slot-zone"
              name="zone"
              defaultValue={zone?.id}
              className={toolbarInputClass}
            >
              {list.zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                  {z.status === 'suspended' ? ' (paused)' : ''}
                </option>
              ))}
            </select>
            <button type="submit" className={buttonClass('secondary', undefined, 'sm')}>
              Show
            </button>
          </form>
        ) : null}
      </div>

      <Segmented
        label="Delivery date"
        items={days.map((d) => ({
          href: hrefFor({ date: d }),
          label: d === today ? 'Today' : dayLabel(d),
          active: d === date,
        }))}
      />

      {!list ? (
        <Alert tone="danger">Slots could not be loaded. Reload the page.</Alert>
      ) : !zone ? (
        <EmptyState title="No service zones yet">
          Add a zone in Service zones &amp; PINs before adding slots.
        </EmptyState>
      ) : (
        <Card
          flush
          title={`Delivery slots · ${zone.name}`}
          description={`${formatBusinessDate(date)}${zone.status === 'suspended' ? ' · deliveries in this zone are paused' : ''}`}
          testId="delivery-slots"
          actions={
            editable ? <SlotDrawer zoneId={zone.id} zoneName={zone.name} date={date} /> : null
          }
        >
          {list.slots.length === 0 ? (
            <div className="px-[18px] pb-4">
              <EmptyState title="No slots on this date">
                {editable ? 'Add the windows customers can choose.' : null}
              </EmptyState>
            </div>
          ) : (
            <Table caption={`Delivery slots on ${formatBusinessDate(date)}`} bare>
              <thead>
                <tr>
                  <Th>Window</Th>
                  <Th>Order cutoff</Th>
                  <Th className="text-right">Capacity</Th>
                  <Th>Booked</Th>
                  <Th>Status</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {list.slots.map((s) => (
                  <tr key={s.id} data-testid="delivery-slot">
                    <Td className="font-semibold whitespace-nowrap">
                      {wallClock(s.startsAt)} – {wallClock(s.endsAt)}
                    </Td>
                    <Td className="text-ink-2">{cutoffLabel(s.cutoffAt, s.slotDate)}</Td>
                    <Td className="text-right tabular-nums">{s.capacity}</Td>
                    <Td>
                      <span className="flex w-[180px] items-center gap-2.5">
                        <span className="flex-1">
                          <ProgressBar
                            value={s.capacity > 0 ? (s.bookedCount / s.capacity) * 100 : 0}
                            label={`${s.bookedCount} of ${s.capacity} booked`}
                          />
                        </span>
                        <span className="text-xs text-ink-3 tabular-nums">
                          {s.bookedCount}/{s.capacity}
                        </span>
                      </span>
                    </Td>
                    <Td>
                      <Badge tone={STATE_TONES[s.state]}>{STATE_LABELS[s.state]}</Badge>
                    </Td>
                    <Td className="text-right">
                      {editable ? (
                        <SlotDrawer zoneId={zone.id} zoneName={zone.name} date={date} slot={s} />
                      ) : null}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}
      <Note>
        Slot windows, cutoffs and capacity in the dev data are DEV placeholders. Set the real values
        before launch.
      </Note>
    </>
  );
}
