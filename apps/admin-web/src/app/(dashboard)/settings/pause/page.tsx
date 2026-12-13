import type { Metadata } from 'next';
import { Icon } from '@/components/ui/icons';
import { Alert, Badge, Card, EmptyState, Table, Td, Th } from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { zoneListSchema } from '@/lib/server/rpc-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { PauseDeliveries } from '../zones/zone-forms';

export const metadata: Metadata = { title: 'Pause deliveries' };

/**
 * Pause deliveries (m1 Settings design; ADR-0018 §8): suspends every zone or one zone with a
 * message that customers see. New quotes and orders are refused while a zone is paused;
 * orders already placed are not changed. super_admin and operations, with a reason.
 */
export default async function PausePage() {
  await requireCapability('manageDeliverySettings');
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_list_zones');
  const parsed = zoneListSchema.safeParse(data);
  const zones = !error && parsed.success ? parsed.data : null;
  const allPaused = Boolean(zones?.length) && zones?.every((z) => z.status === 'suspended');
  const anyPaused = zones?.some((z) => z.status === 'suspended') ?? false;

  return (
    <>
      <div>
        <h2 className="text-lg font-semibold text-ink">Pause deliveries</h2>
        <p className="text-[12.5px] text-ink-2">
          Stop new orders for a while, for example for weather or a holiday. Customers see your
          message in the app.
        </p>
      </div>
      {!zones ? (
        <Alert tone="danger">Zones could not be loaded. Reload the page.</Alert>
      ) : zones.length === 0 ? (
        <EmptyState title="No service zones yet" />
      ) : (
        <>
          <section
            className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-white px-[18px] py-4"
            data-testid="pause-all"
          >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-tint text-brand-deep">
              <Icon name="pause" size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">
                {allPaused ? 'All deliveries are paused' : 'Pause all deliveries'}
              </p>
              <p className="text-[12.5px] text-ink-2">
                {allPaused
                  ? 'Customers can’t place orders in any zone until you resume.'
                  : 'Customers see your message and can’t place orders until you resume.'}
              </p>
            </div>
            {allPaused ? (
              <PauseDeliveries zone={null} paused={false} label="Resume all deliveries" />
            ) : (
              <PauseDeliveries zone={null} paused label="Pause store" />
            )}
            {anyPaused && !allPaused ? (
              <PauseDeliveries zone={null} paused={false} label="Resume all" />
            ) : null}
          </section>

          <Card flush title="Zones" description="Pause or resume one zone at a time.">
            <Table caption="Zones and their delivery state" bare>
              <thead>
                <tr>
                  <Th>Zone</Th>
                  <Th>State</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {zones.map((zone) => (
                  <tr key={zone.id} data-testid={`pause-zone-${zone.code}`}>
                    <Td>
                      <span className="block font-semibold">{zone.name}</span>
                      <span className="block text-[11.5px] text-ink-3">{zone.code}</span>
                    </Td>
                    <Td>
                      <Badge tone={zone.status === 'active' ? 'success' : 'warning'}>
                        {zone.status === 'active' ? 'Taking orders' : 'Paused'}
                      </Badge>
                      {zone.status === 'suspended' && zone.suspensionMessage ? (
                        <span className="mt-1 block text-[11.5px] text-ink-2">
                          “{zone.suspensionMessage}”
                        </span>
                      ) : null}
                    </Td>
                    <Td className="text-right">
                      {zone.status === 'active' ? (
                        <PauseDeliveries zone={zone} paused label="Pause" />
                      ) : (
                        <PauseDeliveries zone={zone} paused={false} label="Resume" />
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </>
      )}
    </>
  );
}
