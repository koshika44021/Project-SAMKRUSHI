import type { Metadata } from 'next';
import { Alert, Badge, Card, EmptyState, Note } from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { zoneListSchema } from '@/lib/server/rpc-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { AddPin, RemovePin, RenameZone } from './zone-forms';

export const metadata: Metadata = { title: 'Service zones & PINs' };

/**
 * Service zones & PINs (ADR-0018 §8): the zones and the PIN codes each one delivers to.
 * super_admin and operations rename a zone and add or remove PINs, each with a reason. A PIN
 * belongs to one zone; serviceability never guesses coverage from city or locality names.
 */
export default async function ZonesPage() {
  await requireCapability('manageDeliverySettings');
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_list_zones');
  const parsed = zoneListSchema.safeParse(data);
  const zones = !error && parsed.success ? parsed.data : null;

  return (
    <>
      <div>
        <h2 className="text-lg font-semibold text-ink">Service zones &amp; PINs</h2>
        <p className="text-[12.5px] text-ink-2">
          Customers can order when their address PIN code is in a zone. Pause a zone in Pause
          deliveries.
        </p>
      </div>
      {!zones ? (
        <Alert tone="danger">Zones could not be loaded. Reload the page.</Alert>
      ) : zones.length === 0 ? (
        <EmptyState title="No service zones yet">
          Zones are set up during deployment (see the deployment runbook).
        </EmptyState>
      ) : (
        zones.map((zone) => (
          <Card
            key={zone.id}
            testId={`zone-${zone.code}`}
            title={zone.name}
            description={
              <>
                {zone.code} · {zone.openSlots} open {zone.openSlots === 1 ? 'slot' : 'slots'} ahead
                {zone.isTest ? ' · DEV test zone' : ''}
              </>
            }
            actions={
              <>
                <Badge tone={zone.status === 'active' ? 'success' : 'warning'}>
                  {zone.status === 'active' ? 'Taking orders' : 'Paused'}
                </Badge>
                <RenameZone zone={zone} />
              </>
            }
          >
            {zone.status === 'suspended' && zone.suspensionMessage ? (
              <p className="mb-3 text-[12.5px] text-ink-2">
                Customers see: “{zone.suspensionMessage}”
              </p>
            ) : null}
            <p className="mb-2 text-xs font-medium text-ink-2">PIN codes ({zone.pins.length})</p>
            {zone.pins.length ? (
              <ul className="mb-4 flex flex-wrap gap-2" data-testid={`pins-${zone.code}`}>
                {zone.pins.map((pin) => (
                  <li
                    key={pin}
                    className="flex h-7 items-center gap-1 rounded-full bg-surface pr-1 pl-3 text-[12.5px] font-medium tabular-nums"
                  >
                    {pin}
                    <RemovePin zone={zone} pin={pin} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-4 text-[12.5px] text-ink-3">No PIN codes yet.</p>
            )}
            <AddPin zone={zone} />
          </Card>
        ))
      )}
      <Note>
        Zone names and PIN codes in the dev data are DEV placeholders. The founders confirm the real
        delivery area before launch.
      </Note>
    </>
  );
}
