import type { Metadata } from 'next';
import { Alert, Card, formatDateTimeIst, Note } from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { StoreNameForm, SupportContactsForm } from './store-forms';

export const metadata: Metadata = { title: 'Store & contacts' };

const asText = (value: unknown) => (typeof value === 'string' ? value : '');

/**
 * Store & contacts (ADR-0018 §8): the store name and the support contacts that customers
 * see. super_admin only; every change needs a reason and is audited. These replace the
 * deploy step that set the values with SQL.
 */
export default async function StoreSettingsPage() {
  await requireCapability('manageCheckoutSettings');
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('app_settings')
    .select('key, value, version, updated_at')
    .in('key', ['store.display_name', 'support.contacts']);
  const rows = new Map((data ?? []).map((row) => [row.key, row]));
  const name = rows.get('store.display_name');
  const contacts = rows.get('support.contacts');
  const contactValue =
    contacts?.value && typeof contacts.value === 'object' && !Array.isArray(contacts.value)
      ? (contacts.value as Record<string, unknown>)
      : {};
  const updated = (row: typeof name) =>
    row ? `Version ${row.version} · changed ${formatDateTimeIst(row.updated_at)}` : 'Not set yet';

  return (
    <>
      <div>
        <h2 className="text-lg font-semibold text-ink">Store &amp; contacts</h2>
        <p className="text-[12.5px] text-ink-2">
          What customers see: the store name, and how to reach support in the app and on the public
          Contact page.
        </p>
      </div>
      {error ? <Alert tone="danger">Settings could not be loaded. Reload the page.</Alert> : null}
      <Card title="Store" description={updated(name)} testId="store-card">
        <StoreNameForm value={asText(name?.value)} version={name?.version ?? null} />
      </Card>
      <Card title="Support contacts" description={updated(contacts)} testId="support-contacts-card">
        <SupportContactsForm
          value={{
            phone: asText(contactValue.phone),
            email: asText(contactValue.email),
            hours: asText(contactValue.hours),
          }}
          version={contacts?.version ?? null}
        />
      </Card>
      <Note>
        Values starting with DEV are placeholders from the dev seed. Enter the founder-approved
        values before launch.
      </Note>
    </>
  );
}
