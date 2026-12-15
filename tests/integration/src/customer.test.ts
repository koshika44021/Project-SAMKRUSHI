import {
  ADDRESS_COLUMNS,
  addressFromRow,
  apiErrorSchema,
  apiSuccessSchema,
  appConfigDataSchema,
  catalogResponseDataSchema,
  deliverySlotsDataSchema,
  saveAddressDataSchema,
  serviceabilityDataSchema,
  toBusinessDate,
} from '@samkrushi/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, anon, functionUrl, SUPABASE_URL, userClient } from './setup.ts';

// Phase 5 customer API end to end (ADR-0013): app config, serviceability,
// slots, catalog search, phone OTP sign-in (local test numbers only) and
// address management through save-address / archive-address.
const DEV_ZONE = '5eed0000-0000-4000-8000-0000000000e1';
const PAUSED_ZONE = '5eed0000-0000-4000-8000-0000000000e2';
const CUSTOMER_ONE = '+919999900001'; // config.toml [auth.sms.test_otp], code 123456
const CUSTOMER_TWO = '+919999900002';

const address = {
  label: 'home',
  recipientName: 'IT Recipient',
  contactPhone: '99999 00001',
  line1: 'IT House 1, IT Street',
  locality: 'IT Locality',
  city: 'IT City',
  state: 'IT State',
  pinCode: '999001',
};

async function signInWithPhone(phone: string): Promise<{ client: SupabaseClient; token: string }> {
  const client = anon();
  const sent = await client.auth.signInWithOtp({ phone });
  if (sent.error) throw sent.error;
  const verified = await client.auth.verifyOtp({ phone, token: '123456', type: 'sms' });
  if (verified.error || !verified.data.session) throw verified.error ?? new Error('no session');
  return { client, token: verified.data.session.access_token };
}

async function call(name: string, token: string | null, body: unknown) {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as unknown };
}

const get = async (name: string, params: Record<string, string> = {}) => {
  const response = await fetch(functionUrl(name, params));
  return { status: response.status, body: (await response.json()) as unknown };
};

let one: { client: SupabaseClient; token: string };
let two: { client: SupabaseClient; token: string };

async function archiveAll(session: { client: SupabaseClient; token: string }) {
  const { data } = await session.client.from('customer_addresses').select('id, version');
  for (const row of (data ?? []) as { id: string; version: number }[]) {
    await call('archive-address', session.token, {
      addressId: row.id,
      expectedVersion: row.version,
    });
  }
}

beforeAll(async () => {
  one = await signInWithPhone(CUSTOMER_ONE);
  two = await signInWithPhone(CUSTOMER_TWO);
  // Addresses persist across runs: start from a clean slate (soft archive).
  await archiveAll(one);
  await archiveAll(two);
});

afterAll(async () => {
  await archiveAll(one);
  await archiveAll(two);
});

describe('public customer reads', () => {
  it('get-app-config returns customer-visible settings only', async () => {
    const { status, body } = await get('get-app-config');
    expect(status).toBe(200);
    const data = apiSuccessSchema(appConfigDataSchema).parse(body).data;
    expect(data.serverBusinessDate).toBe(toBusinessDate(new Date()));
    expect(Object.keys(data.settings)).not.toContain('rate_limit.staff_login');
    expect(Object.keys(data.settings)).not.toContain('customer.max_addresses');
    // Packs (ADR-0021): the shown pack types with the default, the daily amounts and the
    // suggestion setting; the reminder setting stays on the server.
    expect(data.packTypes.map((t) => t.code)).toEqual(['three_day', 'five_day', 'one_week']);
    expect(data.packTypes.find((t) => t.isDefault)?.code).toBe('three_day');
    expect(data.nutritionTargets.map((t) => t.ageGroup)).toEqual(['child', 'teen', 'adult']);
    expect(Object.keys(data.settings)).toContain('packs.suggestions');
    expect(Object.keys(data.settings)).not.toContain('packs.reminder');
  });

  it('get-serviceability distinguishes every result', async () => {
    const parse = (body: unknown) => apiSuccessSchema(serviceabilityDataSchema).parse(body).data;
    const ok = parse((await get('get-serviceability', { pin: '999001' })).body);
    expect(ok.result).toBe('serviceable');
    expect(ok.zone?.id).toBe(DEV_ZONE);
    expect(ok.nextDeliveryDates.length).toBeGreaterThan(0);
    expect(parse((await get('get-serviceability', { pin: '999009' })).body).result).toBe(
      'suspended',
    );
    expect(parse((await get('get-serviceability', { pin: '999555' })).body).result).toBe(
      'not_serviceable',
    );
    expect(parse((await get('get-serviceability', { pin: '0123' })).body).result).toBe(
      'invalid_pin',
    );
    expect((await get('get-serviceability')).status).toBe(400);
  });

  it('get-delivery-slots returns server-computed slot state', async () => {
    const { status, body } = await get('get-delivery-slots', { zoneId: DEV_ZONE, days: '3' });
    expect(status).toBe(200);
    const data = apiSuccessSchema(deliverySlotsDataSchema).parse(body).data;
    expect(data.days.length).toBeGreaterThan(0);
    expect(data.days.length).toBeLessThanOrEqual(3);
    expect(
      data.days
        .flatMap((d) => d.slots)
        .every((s) => ['available', 'full', 'closed'].includes(s.state)),
    ).toBe(true);
    expect((await get('get-delivery-slots', { zoneId: PAUSED_ZONE })).status).toBe(404);
    expect((await get('get-delivery-slots', { zoneId: 'nope' })).status).toBe(400);
  });

  it('get-catalog searches on the server and paginates', async () => {
    const businessDate = toBusinessDate(new Date());
    const parse = (body: unknown) => apiSuccessSchema(catalogResponseDataSchema).parse(body).data;
    const found = parse(
      (await get('get-catalog', { businessDate, includeUnavailable: 'true', q: 'VEGETABLE' })).body,
    );
    expect(found.products.length).toBeGreaterThan(0);
    expect(found.products.every((p) => /vegetable/i.test(`${p.name} ${p.category.name}`))).toBe(
      true,
    );
    const none = parse(
      (await get('get-catalog', { businessDate, includeUnavailable: 'true', q: 'zzqqxx' })).body,
    );
    expect(none.products).toEqual([]);
    const page = parse(
      (await get('get-catalog', { businessDate, includeUnavailable: 'true', pageSize: '1' })).body,
    );
    expect(page.products).toHaveLength(1);
    expect(page.pagination?.totalItems).toBeGreaterThan(1);
    const ids = parse(
      (
        await get('get-catalog', {
          businessDate,
          includeUnavailable: 'true',
          productIds: '5eed0000-0000-4000-8000-0000000000a2',
        })
      ).body,
    );
    expect(ids.products.map((p) => p.productId)).toEqual(['5eed0000-0000-4000-8000-0000000000a2']);
  });

  it('categories are publicly readable (active only)', async () => {
    const { data, error } = await anon().from('categories').select('code, name, is_active');
    expect(error).toBeNull();
    expect((data ?? []).length).toBeGreaterThan(0);
    expect((data ?? []).every((c) => (c as { is_active: boolean }).is_active)).toBe(true);
  });
});

describe('phone sign-in and addresses', () => {
  it('a phone sign-up is a customer with a profile', async () => {
    const { data } = await one.client.rpc('my_access').single();
    expect((data as { roles: string[] }).roles).toEqual(['customer']);
    const profile = await one.client.rpc('customer_update_profile', {
      p_full_name: 'IT Customer One',
      p_email: null,
    });
    expect(profile.error).toBeNull();
    expect((profile.data as { phone: string }).phone).toBe(CUSTOMER_ONE);
  });

  it('save-address requires a signed-in customer', async () => {
    expect((await call('save-address', null, { action: 'create', address })).status).toBe(401);
    const staff = await userClient('customer-api-ops', ['operations_admin']);
    const { data } = await staff.client.auth.getSession();
    const asStaff = await call('save-address', data.session?.access_token ?? null, {
      action: 'create',
      address,
    });
    expect(asStaff.status).toBe(403);
  });

  it('validates input with field errors', async () => {
    const { status, body } = await call('save-address', one.token, {
      action: 'create',
      address: { ...address, pinCode: '12' },
    });
    expect(status).toBe(400);
    const error = apiErrorSchema.parse(body).error;
    expect(error.details?.some((d) => d.field.endsWith('pinCode'))).toBe(true);
  });

  it('creates, updates, sets default and archives own addresses', async () => {
    const parse = (body: unknown) => apiSuccessSchema(saveAddressDataSchema).parse(body).data;
    const first = parse(
      (await call('save-address', one.token, { action: 'create', address })).body,
    );
    expect(first.isDefault).toBe(true);
    expect(first.serviceability?.result).toBe('serviceable');

    const second = parse(
      (
        await call('save-address', one.token, {
          action: 'create',
          address: { ...address, label: 'work', pinCode: '999555' },
        })
      ).body,
    );
    expect(second.isDefault).toBe(false);
    expect(second.serviceability?.result).toBe('not_serviceable');

    const updated = parse(
      (
        await call('save-address', one.token, {
          action: 'update',
          addressId: second.id,
          expectedVersion: second.version,
          address: { ...address, label: 'work', pinCode: '999002' },
        })
      ).body,
    );
    expect(updated.serviceability?.result).toBe('serviceable');

    const stale = await call('save-address', one.token, {
      action: 'update',
      addressId: second.id,
      expectedVersion: second.version,
      address,
    });
    expect(stale.status).toBe(409);

    expect(
      (await call('save-address', one.token, { action: 'set_default', addressId: second.id }))
        .status,
    ).toBe(200);
    const { data: rows } = await one.client
      .from('customer_addresses')
      .select(ADDRESS_COLUMNS)
      .order('created_at');
    const list = (rows ?? []).map((row) => addressFromRow(row as Record<string, unknown>));
    expect(list.map((a) => a.isDefault)).toEqual([false, true]);
    expect(list[0]?.contactPhone).toBe('+919999900001');

    // Another customer can neither see nor archive these.
    const { data: theirs } = await two.client.from('customer_addresses').select('id');
    expect(theirs).toEqual([]);
    const foreign = await call('archive-address', two.token, {
      addressId: first.id,
      expectedVersion: list[0]?.version ?? 1,
    });
    expect(foreign.status).toBe(404);

    const archived = await call('archive-address', one.token, {
      addressId: first.id,
      expectedVersion: list[0]?.version ?? 1,
    });
    expect(archived.status).toBe(200);
    const { data: after } = await one.client.from('customer_addresses').select('id');
    expect((after ?? []).map((r) => (r as { id: string }).id)).toEqual([second.id]);

    // Soft archive: the row still exists for order snapshots.
    const { data: kept } = await admin
      .from('customer_addresses')
      .select('archived_at')
      .eq('id', first.id)
      .single();
    expect((kept as { archived_at: string | null }).archived_at).not.toBeNull();
  });

  it('customers cannot write the address table directly', async () => {
    const { error } = await one.client
      .from('customer_addresses')
      .update({ line1: 'Hacked' })
      .eq('pin_code', '999001');
    expect(error?.code).toBe('42501');
  });
});
