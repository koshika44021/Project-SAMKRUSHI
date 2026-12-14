import { describe, expect, it } from 'vitest';
import {
  AGE_GROUP_LABELS,
  ageGroupCountLabel,
  familyCounts,
  familyMaxMembers,
  householdMemberRowSchema,
  memberDisplayName,
  removeFamilyMemberRequestSchema,
  saveFamilyMemberRequestSchema,
  sortFamily,
} from './family.ts';

const ID_1 = '5eed0000-0000-4000-8000-000000000a01';
const ID_2 = '5eed0000-0000-4000-8000-000000000a02';
const ID_3 = '5eed0000-0000-4000-8000-000000000a03';

describe('age groups', () => {
  it('match decisions 83 and 92', () => {
    expect(AGE_GROUP_LABELS.child).toEqual({ label: 'Child', years: '1–12 years' });
    expect(AGE_GROUP_LABELS.teen).toEqual({ label: 'Teen', years: '13–18 years' });
    expect(AGE_GROUP_LABELS.adult).toEqual({ label: 'Adult', years: 'Above 18 years' });
  });
});

describe('saveFamilyMemberRequestSchema', () => {
  it('adds a member with an optional name', () => {
    expect(saveFamilyMemberRequestSchema.parse({ ageGroup: 'child' })).toEqual({
      displayName: null,
      ageGroup: 'child',
    });
    expect(
      saveFamilyMemberRequestSchema.parse({ displayName: '  Ravi   Kumar ', ageGroup: 'teen' })
        .displayName,
    ).toBe('Ravi Kumar');
    expect(
      saveFamilyMemberRequestSchema.parse({ displayName: '   ', ageGroup: 'adult' }).displayName,
    ).toBeNull();
  });

  it('requires an age group and limits the name', () => {
    const noGroup = saveFamilyMemberRequestSchema.safeParse({ displayName: 'Anu' });
    expect(noGroup.success).toBe(false);
    expect(noGroup.error?.issues[0]?.message).toBe('Choose an age group');
    expect(
      saveFamilyMemberRequestSchema.safeParse({ displayName: 'a'.repeat(41), ageGroup: 'adult' })
        .success,
    ).toBe(false);
    expect(
      saveFamilyMemberRequestSchema.safeParse({ displayName: 'a'.repeat(40), ageGroup: 'adult' })
        .success,
    ).toBe(true);
    expect(saveFamilyMemberRequestSchema.safeParse({ ageGroup: 'baby' }).success).toBe(false);
  });

  it('changes a member only with its version', () => {
    expect(
      saveFamilyMemberRequestSchema.safeParse({
        memberId: ID_1,
        expectedVersion: 2,
        ageGroup: 'adult',
      }).success,
    ).toBe(true);
    expect(
      saveFamilyMemberRequestSchema.safeParse({ memberId: ID_1, ageGroup: 'adult' }).success,
    ).toBe(false);
    expect(
      saveFamilyMemberRequestSchema.safeParse({ expectedVersion: 2, ageGroup: 'adult' }).success,
    ).toBe(false);
  });
});

describe('removeFamilyMemberRequestSchema', () => {
  it('needs the member and its version', () => {
    expect(
      removeFamilyMemberRequestSchema.safeParse({ memberId: ID_1, expectedVersion: 1 }).success,
    ).toBe(true);
    expect(removeFamilyMemberRequestSchema.safeParse({ memberId: ID_1 }).success).toBe(false);
    expect(
      removeFamilyMemberRequestSchema.safeParse({ memberId: 'x', expectedVersion: 1 }).success,
    ).toBe(false);
  });
});

describe('householdMemberRowSchema', () => {
  it('turns a table row into a member', () => {
    expect(
      householdMemberRowSchema.parse({
        id: ID_1,
        is_account_holder: true,
        display_name: null,
        age_group: null,
        version: 1,
        created_at: '2026-12-14T09:00:00+00:00',
      }),
    ).toEqual({
      id: ID_1,
      isAccountHolder: true,
      displayName: null,
      ageGroup: null,
      version: 1,
      createdAt: '2026-12-14T09:00:00+00:00',
    });
  });
});

describe('family list helpers', () => {
  const members = [
    {
      id: ID_3,
      isAccountHolder: false,
      displayName: null,
      ageGroup: 'child' as const,
      createdAt: '2026-12-14T10:00:00Z',
    },
    {
      id: ID_2,
      isAccountHolder: false,
      displayName: 'Ravi',
      ageGroup: 'adult' as const,
      createdAt: '2026-12-14T09:30:00Z',
    },
    {
      id: ID_1,
      isAccountHolder: true,
      displayName: 'Priya',
      ageGroup: null,
      createdAt: '2026-12-14T09:45:00Z',
    },
  ];

  it('lists the account holder first, then by when members were added', () => {
    expect(sortFamily(members).map((m) => m.id)).toEqual([ID_1, ID_2, ID_3]);
    expect(members[0]?.id).toBe(ID_3);
  });

  it('names an unnamed member by its position', () => {
    const sorted = sortFamily(members);
    expect(sorted.map((m, index) => memberDisplayName(m, index + 1))).toEqual([
      'Priya',
      'Ravi',
      'Member 3',
    ]);
    expect(memberDisplayName({ displayName: '  ' }, 5)).toBe('Member 5');
  });

  it('counts members per age group, with Member 1 before it picks one', () => {
    expect(familyCounts(members)).toEqual({ total: 3, child: 1, teen: 0, adult: 1, unset: 1 });
    expect(ageGroupCountLabel('adult', 2)).toBe('2 adults');
    expect(ageGroupCountLabel('teen', 1)).toBe('1 teen');
    expect(ageGroupCountLabel('child', 3)).toBe('3 children');
  });

  it('reads the member limit from the app config', () => {
    expect(familyMaxMembers({ 'family.max_members': 10 })).toBe(10);
    expect(familyMaxMembers({ 'family.max_members': 4 })).toBe(4);
    expect(familyMaxMembers({ 'family.max_members': 500 })).toBe(50);
    expect(familyMaxMembers({ 'family.max_members': '4' })).toBe(10);
    expect(familyMaxMembers({ 'family.max_members': 0 })).toBe(10);
    expect(familyMaxMembers(undefined)).toBe(10);
  });
});
