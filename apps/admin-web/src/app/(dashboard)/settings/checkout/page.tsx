import { CHECKOUT_SETTING_KEYS, CHECKOUT_SETTINGS } from '@samkrushi/shared';
import type { Metadata } from 'next';
import { Alert, Card, formatDateTimeIst } from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { CheckoutSettingEditor } from '../../_payments/buttons';

export const metadata: Metadata = { title: 'Fees & limits' };

/**
 * Checkout settings (business decision 36, master §13.14): every checkout,
 * payment, tax, fee, hold, cancellation and refund rule is a setting. Only
 * super_admin edits; each change needs a reason and is audited. Values are
 * validated here and again in the database.
 */
export default async function CheckoutSettingsPage() {
  await requireCapability('manageCheckoutSettings');
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('app_settings')
    .select('key, value, description, version, updated_at')
    .in('key', CHECKOUT_SETTING_KEYS);
  const rows = new Map((data ?? []).map((row) => [row.key, row]));

  return (
    <>
      <div>
        <h2 className="text-lg font-semibold text-ink">Fees &amp; limits</h2>
        <p className="text-[12.5px] text-ink-2">
          Checkout settings. Values marked PROTOTYPE were approved for the prototype on 2026-12-02
          and need founder confirmation before production. Checkout stops (fails closed) if a
          required setting is missing.
        </p>
      </div>
      {error ? <Alert tone="danger">Settings could not be loaded.</Alert> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {CHECKOUT_SETTING_KEYS.map((key) => {
          const row = rows.get(key);
          return (
            <Card key={key} title={CHECKOUT_SETTINGS[key].label}>
              <p className="text-xs text-ink-2">{CHECKOUT_SETTINGS[key].help}</p>
              <p className="mt-1 font-mono text-xs text-ink-3">{key}</p>
              {row ? (
                <p className="mt-1 text-xs text-ink-3">
                  {row.description} · v{row.version} · {formatDateTimeIst(row.updated_at)}
                </p>
              ) : (
                <div className="mt-2">
                  <Alert tone="warning">
                    Not set — checkout is unavailable until this is configured.
                  </Alert>
                </div>
              )}
              <div className="mt-3">
                <CheckoutSettingEditor
                  settingKey={key}
                  value={row ? JSON.stringify(row.value, null, 2) : ''}
                  version={row?.version ?? null}
                />
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
