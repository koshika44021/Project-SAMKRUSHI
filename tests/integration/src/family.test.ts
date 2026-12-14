import {
  apiErrorSchema,
  apiSuccessSchema,
  appConfigDataSchema,
  familyMaxMembers,
  HOUSEHOLD_MEMBER_COLUMNS,
  type HouseholdMember,
  householdMemberRowSchema,
  removeFamilyMemberDataSchema,
  saveFamilyMemberDataSchema,
  sortFamily,
} from '@samkrushi/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  admin,
  anon,
  functionUrl,
  PASSWORD,
  SUPABASE_URL,
  uniqueMobile,
  userClient,
} from './setup.ts';

// M2-3 family members end to end (ADR-0019): Member 1 with the sign-up, the
// save-family-member and remove-family-member functions, owner-only reads,
// the member limit, and the limit in the app config. Customers are created
// with the admin API and sign in with a password, so no SMS codes are used.
type Session = { client: SupabaseClient; token: string };

async function phoneCustomer(): Promise<Session> {
  const phone = `+91${uniqueMobile()}`;
  const created = await admin.auth.admin.createUser({
    phone,
    password: PASSWORD,
    phone_confirm: true,
  });
  if (created.error) throw created.error;
  const client = anon();
  const signedIn = await client.auth.signInWithPassword({ phone, password: PASSWORD });
  if (signedIn.error || !signedIn.data.session) throw signedIn.error ?? new Error('no session');
  return { client, token: signedIn.data.session.access_token };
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

const saved = (body: unknown) => apiSuccessSchema(saveFamilyMemberDataSchema).parse(body).data;
const failed = (body: unknown) => apiErrorSchema.parse(body).error;

async function members(session: Session): Promise<HouseholdMember[]> {
  const { data, error } = await session.client
    .from('household_members')
    .select(HOUSEHOLD_MEMBER_COLUMNS);
  if (error) throw error;
  return sortFamily((data ?? []).map((row) => householdMemberRowSchema.parse(row)));
}

let one: Session;
let two: Session;

beforeAll(async () => {
  one = await phoneCustomer();
  two = await phoneCustomer();
});

afterAll(async () => {
  // The limit test changes the setting; always put the founder value back (decision 64).
  await admin.from('app_settings').update({ value: 10 }).eq('key', 'family.max_members');
});

describe('family members', () => {
  it('a new customer starts with Member 1 and no age group', async () => {
    const list = await members(one);
    expect(list).toHaveLength(1);
    expect(list[0]?.isAccountHolder).toBe(true);
    expect(list[0]?.ageGroup).toBeNull();
  });

  it('Member 1 picks an age group, and members are added with or without a name', async () => {
    const [holder] = await members(one);
    const picked = await call('save-family-member', one.token, {
      memberId: holder?.id,
      expectedVersion: holder?.version,
      displayName: ' IT Priya ',
      ageGroup: 'adult',
    });
    expect(picked.status).toBe(200);
    expect(saved(picked.body)).toMatchObject({
      displayName: 'IT Priya',
      ageGroup: 'adult',
      version: 2,
    });

    const child = await call('save-family-member', one.token, { ageGroup: 'child' });
    expect(child.status).toBe(200);
    expect(saved(child.body)).toMatchObject({
      displayName: null,
      ageGroup: 'child',
      isAccountHolder: false,
    });
    const teen = await call('save-family-member', one.token, {
      displayName: 'IT Ravi',
      ageGroup: 'teen',
    });
    expect(teen.status).toBe(200);

    const list = await members(one);
    expect(list.map((m) => m.ageGroup)).toEqual(['adult', 'child', 'teen']);
  });

  it('checks the request and the row version', async () => {
    const missing = await call('save-family-member', one.token, { displayName: 'No group' });
    expect(failed(missing.body).code).toBe('VALIDATION_ERROR');

    const child = (await members(one))[1];
    const stale = await call('save-family-member', one.token, {
      memberId: child?.id,
      expectedVersion: 99,
      ageGroup: 'teen',
    });
    expect(failed(stale.body)).toMatchObject({
      code: 'CONFLICT',
      message: 'This family member was changed elsewhere. Reload and try again.',
    });
  });

  it('removes a member but never Member 1', async () => {
    const [holder, , teen] = await members(one);
    const keep = await call('remove-family-member', one.token, {
      memberId: holder?.id,
      expectedVersion: holder?.version,
    });
    expect(failed(keep.body)).toMatchObject({
      code: 'CONFLICT',
      message: "Member 1 is you and can't be removed",
    });

    const removed = await call('remove-family-member', one.token, {
      memberId: teen?.id,
      expectedVersion: teen?.version,
    });
    expect(removed.status).toBe(200);
    expect(apiSuccessSchema(removeFamilyMemberDataSchema).parse(removed.body).data.id).toBe(
      teen?.id,
    );
    expect(await members(one)).toHaveLength(2);
  });

  it('keeps each family to its owner', async () => {
    const child = (await members(one))[1];
    expect((await members(two)).map((m) => m.isAccountHolder)).toEqual([true]);
    const change = await call('save-family-member', two.token, {
      memberId: child?.id,
      expectedVersion: child?.version,
      ageGroup: 'adult',
    });
    expect(failed(change.body).code).toBe('NOT_FOUND');
    const remove = await call('remove-family-member', two.token, {
      memberId: child?.id,
      expectedVersion: child?.version,
    });
    expect(failed(remove.body).code).toBe('NOT_FOUND');

    const signedOut = await call('save-family-member', null, { ageGroup: 'adult' });
    expect(failed(signedOut.body).code).toBe('UNAUTHENTICATED');
    const staff = await userClient('family-ops', ['operations_admin'], { staff: true });
    const { data: session } = await staff.client.auth.getSession();
    const staffCall = await call('save-family-member', session.session?.access_token ?? null, {
      ageGroup: 'adult',
    });
    expect(failed(staffCall.body).code).toBe('FORBIDDEN');
    const { data: staffRows } = await staff.client.from('household_members').select('id');
    expect(staffRows ?? []).toHaveLength(0);
  });

  it('stops at the member limit, which the app config carries', async () => {
    const config = await fetch(functionUrl('get-app-config'));
    const settings = apiSuccessSchema(appConfigDataSchema).parse(await config.json()).data.settings;
    expect(familyMaxMembers(settings)).toBe(10);

    const { error } = await admin
      .from('app_settings')
      .update({ value: 3 })
      .eq('key', 'family.max_members');
    if (error) throw error;
    const third = await call('save-family-member', one.token, { ageGroup: 'adult' });
    expect(third.status).toBe(200);
    const fourth = await call('save-family-member', one.token, { ageGroup: 'adult' });
    expect(failed(fourth.body)).toMatchObject({
      code: 'CONFLICT',
      message: 'You can add up to 3 family members',
    });
  });
});
