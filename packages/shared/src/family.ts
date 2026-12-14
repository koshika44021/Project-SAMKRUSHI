import { z } from 'zod';

/**
 * Family members (ADR-0019; M2 spec §3; decisions 64, 83, 92). Owner-only data: the app reads
 * the rows through RLS and writes through the save-family-member and remove-family-member
 * functions. Staff never see it.
 */

export const AGE_GROUPS = ['child', 'teen', 'adult'] as const;
export const ageGroupSchema = z.enum(AGE_GROUPS, { error: 'Choose an age group' });
export type AgeGroup = z.infer<typeof ageGroupSchema>;

/** As the Family designs write them (decisions 83, 92: no group for babies under 1). */
export const AGE_GROUP_LABELS: Record<AgeGroup, { label: string; years: string }> = {
  child: { label: 'Child', years: '1–12 years' },
  teen: { label: 'Teen', years: '13–18 years' },
  adult: { label: 'Adult', years: 'Above 18 years' },
};

export const FAMILY_RULES = {
  /** `family.max_members` when the app config has no usable value (decision 64). */
  defaultMaxMembers: 10,
  /** The database clamps the setting to this range too. */
  maxMembersCeiling: 50,
  nameMaxLength: 40,
} as const;

/** A member as the RPCs return it. */
export const householdMemberSchema = z.object({
  id: z.uuid(),
  isAccountHolder: z.boolean(),
  displayName: z.string().nullable(),
  ageGroup: ageGroupSchema.nullable(),
  version: z.int().min(1),
  createdAt: z.string(),
});
export type HouseholdMember = z.infer<typeof householdMemberSchema>;

/** Columns the app selects from `household_members` (RLS: the signed-in customer's rows). */
export const HOUSEHOLD_MEMBER_COLUMNS =
  'id, is_account_holder, display_name, age_group, version, created_at';

/** A table row as PostgREST returns it, turned into a member. */
export const householdMemberRowSchema = z
  .object({
    id: z.uuid(),
    is_account_holder: z.boolean(),
    display_name: z.string().nullable(),
    age_group: ageGroupSchema.nullable(),
    version: z.int().min(1),
    created_at: z.string(),
  })
  .transform((row): HouseholdMember => ({
    id: row.id,
    isAccountHolder: row.is_account_holder,
    displayName: row.display_name,
    ageGroup: row.age_group,
    version: row.version,
    createdAt: row.created_at,
  }));

/** Optional name: trimmed, inner spaces collapsed, empty means none ("Member N"). */
const displayNameSchema = z
  .string()
  .transform((value) => value.trim().replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .max(FAMILY_RULES.nameMaxLength, `Use at most ${FAMILY_RULES.nameMaxLength} characters`),
  )
  .transform((value) => (value === '' ? null : value));

/** POST save-family-member: add (no memberId) or change a member (memberId and its version). */
export const saveFamilyMemberRequestSchema = z
  .object({
    memberId: z.uuid().optional(),
    expectedVersion: z.int().min(1).optional(),
    displayName: displayNameSchema.nullish().transform((value) => value ?? null),
    ageGroup: ageGroupSchema,
  })
  .refine((value) => (value.memberId === undefined) === (value.expectedVersion === undefined), {
    path: ['expectedVersion'],
    message: 'Send the version of the member you change',
  });
export type SaveFamilyMemberRequest = z.input<typeof saveFamilyMemberRequestSchema>;
export const saveFamilyMemberDataSchema = householdMemberSchema;

/** POST remove-family-member. Member 1 (the account holder) can't be removed. */
export const removeFamilyMemberRequestSchema = z.object({
  memberId: z.uuid(),
  expectedVersion: z.int().min(1),
});
export type RemoveFamilyMemberRequest = z.input<typeof removeFamilyMemberRequestSchema>;
export const removeFamilyMemberDataSchema = z.object({ id: z.uuid(), removed: z.literal(true) });

/** Account holder first, then in the order they were added (ADR-0019 §1). */
export function sortFamily<T extends Pick<HouseholdMember, 'id' | 'isAccountHolder' | 'createdAt'>>(
  members: readonly T[],
): T[] {
  return [...members].sort((a, b) => {
    if (a.isAccountHolder !== b.isAccountHolder) return a.isAccountHolder ? -1 : 1;
    const byTime = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    if (byTime !== 0 && !Number.isNaN(byTime)) return byTime;
    return a.id.localeCompare(b.id);
  });
}

/** "Priya", or "Member 3" for an unnamed member at position 3 (1-based, in `sortFamily` order). */
export function memberDisplayName(
  member: Pick<HouseholdMember, 'displayName'>,
  position: number,
): string {
  const name = member.displayName?.trim();
  return name ? name : `Member ${position}`;
}

export type FamilyCounts = Record<AgeGroup, number> & { total: number; unset: number };

/** Members per age group; `unset` is Member 1 before an age group is chosen. */
export function familyCounts(members: readonly Pick<HouseholdMember, 'ageGroup'>[]): FamilyCounts {
  const counts: FamilyCounts = { total: members.length, child: 0, teen: 0, adult: 0, unset: 0 };
  for (const member of members) {
    if (member.ageGroup) counts[member.ageGroup] += 1;
    else counts.unset += 1;
  }
  return counts;
}

const COUNT_WORDS: Record<AgeGroup, [string, string]> = {
  adult: ['adult', 'adults'],
  teen: ['teen', 'teens'],
  child: ['child', 'children'],
};

/** "1 child", "2 adults" (the summary chips). */
export function ageGroupCountLabel(group: AgeGroup, count: number): string {
  const [one, many] = COUNT_WORDS[group];
  return `${count} ${count === 1 ? one : many}`;
}

/** The member limit from the customer app config settings (`family.max_members`). */
export function familyMaxMembers(settings: Readonly<Record<string, unknown>> | undefined): number {
  const value = settings?.['family.max_members'];
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
    ? Math.min(value, FAMILY_RULES.maxMembersCeiling)
    : FAMILY_RULES.defaultMaxMembers;
}
