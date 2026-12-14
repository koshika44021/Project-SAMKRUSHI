import {
  AGE_GROUP_LABELS,
  type AgeGroup,
  ageGroupCountLabel,
  familyCounts,
  familyMaxMembers,
  type HouseholdMember,
  memberDisplayName,
} from '@samkrushi/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { CircleHelp, Info, Lock, Pencil, UserPlus, Users } from 'lucide-react-native';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '@/features/data/auth';
import { useFamily, useSaveFamilyMember } from '@/features/data/family';
import { useAppConfig } from '@/features/data/queries';
import { initials } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { StateView } from './blocks';
import { AgeGroupOptions, FamilyMemberSheet, familyErrorText } from './family-member-sheet';
import { Button, Icon, RoundButton, T, Tag } from './ui';

const SUBTITLE = {
  signedOut: 'Shop for the whole household.',
  firstVisit:
    'Tell us who you shop for. We use age groups to suggest how much to add to each pack and how much milk to book.',
  members: 'Used to suggest how much to add to your packs and how much milk to book.',
} as const;

/** Summary chips in the designs' order: adults, teens, children. */
const CHIP_ORDER: readonly AgeGroup[] = ['adult', 'teen', 'child'];

/** "Adult · above 18 years", "Teen · 13–18 years". */
function ageLine(group: AgeGroup | null): string {
  if (!group) return 'Age group not chosen yet';
  const { label, years } = AGE_GROUP_LABELS[group];
  return `${label} · ${years.charAt(0).toLowerCase()}${years.slice(1)}`;
}

function MemberRow({
  member,
  position,
  lined,
  onEdit,
}: {
  member: HouseholdMember;
  position: number;
  lined: boolean;
  onEdit: () => void;
}) {
  const name = memberDisplayName(member, position);
  const avatar = member.displayName ? initials(member.displayName) : `M${position}`;
  const dark = member.isAccountHolder;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Edit ${name}`}
      onPress={onEdit}
      style={[styles.mem, lined ? styles.line : null]}
      testID={`family-member-${position}`}
    >
      <View style={[styles.mav, dark ? styles.mavDark : null]}>
        <T size={13} weight="bold" color={dark ? colors.pure : colors.deep}>
          {avatar}
        </T>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.nameRow}>
          <T size={14} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>
            {name}
          </T>
          {member.isAccountHolder ? <Tag label="You" tone="or" /> : null}
        </View>
        <T size={11.5} color={colors.ink2}>
          {ageLine(member.ageGroup)}
        </T>
      </View>
      <Icon as={Pencil} size={16} color={colors.ink2} />
    </Pressable>
  );
}

/** The orange family card: member count and age group chips (design m2-app 02). */
function FamilySummary({ members }: { members: readonly HouseholdMember[] }) {
  const counts = familyCounts(members);
  const chips = CHIP_ORDER.filter((group) => counts[group] > 0);
  return (
    <LinearGradient
      colors={[colors.orange, colors.deep]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.summary}
      testID="family-summary"
    >
      <View style={styles.summaryRing} />
      <T size={11.5} color={colors.pure} style={{ opacity: 0.9 }}>
        Your family
      </T>
      <T size={19} weight="bold" color={colors.pure} style={{ marginTop: 1 }}>
        {`${counts.total} ${counts.total === 1 ? 'member' : 'members'}`}
      </T>
      {chips.length ? (
        <View style={styles.chips}>
          {chips.map((group) => (
            <View key={group} style={styles.chip}>
              <T size={11.5} weight="semibold" color={colors.pure}>
                {ageGroupCountLabel(group, counts[group])}
              </T>
            </View>
          ))}
        </View>
      ) : null}
    </LinearGradient>
  );
}

function SignedOut() {
  return (
    <View style={styles.out}>
      <View style={styles.outRing}>
        <Icon as={Users} size={48} color={colors.deep} strokeWidth={1.6} />
      </View>
      <T
        size={18}
        weight="bold"
        style={{ marginTop: 14, textAlign: 'center' }}
        accessibilityRole="header"
      >
        Add your family
      </T>
      <T
        size={12.5}
        color={colors.ink2}
        style={{ marginTop: 4, lineHeight: 18, textAlign: 'center' }}
      >
        {
          "Sign in to save your family's age groups. We'll suggest how much to add to each pack and how much milk to book."
        }
      </T>
      <Button
        compact
        label="Sign in with phone"
        onPress={() => router.push({ pathname: '/login', params: { returnTo: '/(tabs)/family' } })}
        style={{ marginTop: 16, alignSelf: 'stretch' }}
        testID="family-signin"
      />
    </View>
  );
}

/**
 * Family tab (M2 spec §3, ADR-0019 §4; designs m2-app 01–04): signed out,
 * first visit (Member 1 picks an age group), and the members list. The
 * "Suggested for your family" box arrives with the nutrition targets and
 * packs (M2-4, M2-5).
 */
export function FamilyTab() {
  const insets = useSafeAreaInsets();
  const { session, loading } = useSession();
  const signedIn = Boolean(session);
  const family = useFamily(signedIn);
  const config = useAppConfig();
  const max = familyMaxMembers(config.data?.settings);
  const save = useSaveFamilyMember();
  const [picked, setPicked] = useState<AgeGroup | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [pulling, setPulling] = useState(false);
  const openings = useRef(0);
  const [sheet, setSheet] = useState<{
    key: number;
    member: HouseholdMember | null;
    position: number;
  } | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const members = family.data ?? [];
  const holder = members.find((m) => m.isAccountHolder);
  const firstVisit = Boolean(holder && !holder.ageGroup);
  const atLimit = members.length >= max;
  const subtitle =
    !loading && !signedIn
      ? SUBTITLE.signedOut
      : firstVisit
        ? SUBTITLE.firstVisit
        : SUBTITLE.members;

  const openSheet = (member: HouseholdMember | null, position: number) => {
    openings.current += 1;
    setSheet({ key: openings.current, member, position });
    setSheetOpen(true);
  };

  const pickOwnAgeGroup = (group: AgeGroup) => {
    if (!holder) return;
    setPicked(group);
    setPickError(null);
    save.mutate(
      {
        memberId: holder.id,
        expectedVersion: holder.version,
        displayName: holder.displayName,
        ageGroup: group,
      },
      {
        onError: (e) => {
          setPicked(null);
          setPickError(familyErrorText(e));
        },
      },
    );
  };

  const rows = (list: readonly HouseholdMember[], offset: number, linedFirst: boolean) =>
    list.map((member, index) => (
      <MemberRow
        key={member.id}
        member={member}
        position={offset + index + 1}
        lined={linedFirst || index > 0}
        onEdit={() => openSheet(member, offset + index + 1)}
      />
    ));

  const addButton = (
    <Button
      compact
      variant="outline"
      label="Add a family member"
      icon={<Icon as={UserPlus} size={18} color={atLimit ? colors.pure : colors.ink} />}
      trailing={
        firstVisit ? null : (
          <T size={11.5} weight="medium" color={atLimit ? colors.pure : colors.ink2}>
            {`${members.length} of ${max}`}
          </T>
        )
      }
      disabled={atLimit}
      onPress={() => openSheet(null, members.length + 1)}
      style={{ marginTop: 8 }}
      testID="family-add"
    />
  );

  let body;
  if (loading) {
    body = null;
  } else if (!signedIn) {
    body = <SignedOut />;
  } else if (family.isLoading) {
    body = <ActivityIndicator color={colors.orange} style={{ marginTop: 40 }} />;
  } else if (!family.data) {
    body = (
      <StateView
        icon={Users}
        title="We couldn't load your family"
        body="Check your connection and try again."
        action={{ label: 'Try again', onPress: () => void family.refetch() }}
      />
    );
  } else {
    body = (
      <ScrollView
        contentContainerStyle={styles.page}
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={() => {
              setPulling(true);
              void family.refetch().finally(() => setPulling(false));
            }}
          />
        }
      >
        {firstVisit && holder ? (
          <>
            <View style={styles.card}>
              {rows([holder], 0, false)}
              <View style={styles.pick}>
                <T size={12.5} weight="semibold" style={{ marginBottom: 6 }}>
                  Which age group are you in?
                </T>
                <AgeGroupOptions
                  value={picked}
                  onChange={pickOwnAgeGroup}
                  disabled={save.isPending}
                  testIDPrefix="family-age"
                />
                {pickError ? (
                  <T
                    size={13}
                    color={colors.deep}
                    style={{ marginTop: 8 }}
                    accessibilityLiveRegion="polite"
                  >
                    {pickError}
                  </T>
                ) : null}
              </View>
              {rows(
                members.filter((m) => m !== holder),
                1,
                true,
              )}
            </View>
            {addButton}
            <View style={[styles.card, styles.privacy]}>
              <View style={styles.ibox}>
                <Icon as={Lock} size={16} color={colors.deep} />
              </View>
              <View style={{ flex: 1 }}>
                <T size={13} weight="bold">
                  Only you can see this
                </T>
                <T size={12} color={colors.ink2} style={{ lineHeight: 17 }}>
                  {`We keep just a name (optional) and an age group for each member. Up to ${max} members.`}
                </T>
              </View>
            </View>
          </>
        ) : (
          <>
            {members.length ? <FamilySummary members={members} /> : null}
            {members.length ? (
              <View style={[styles.card, { marginTop: 8 }]}>{rows(members, 0, false)}</View>
            ) : null}
            {addButton}
            <View style={styles.note}>
              <Icon as={Info} size={13} color="rgba(0,0,0,0.5)" />
              <T size={11} color={colors.ink2} style={{ flex: 1, lineHeight: 16 }}>
                {
                  "Suggestions use NIN reference amounts for each age group. They're a guide, not diet advice."
                }
              </T>
            </View>
          </>
        )}
      </ScrollView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.head, { paddingTop: insets.top + 6 }]}>
        <View style={styles.titleRow}>
          <T size={20} weight="bold" style={{ letterSpacing: -0.3 }} accessibilityRole="header">
            Family
          </T>
          <RoundButton
            icon={CircleHelp}
            label="Help"
            size={34}
            onPress={() => router.push('/help')}
          />
        </View>
        <T size={12} color={colors.ink2} style={{ lineHeight: 17 }} testID="family-subtitle">
          {subtitle}
        </T>
      </View>
      {body}
      {sheet ? (
        <FamilyMemberSheet
          key={sheet.key}
          visible={sheetOpen}
          onClose={() => setSheetOpen(false)}
          member={sheet.member}
          position={sheet.position}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { backgroundColor: colors.white, paddingHorizontal: 14, paddingBottom: 8 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 2,
  },
  page: { padding: 10, paddingBottom: 24 },
  card: {
    backgroundColor: colors.pure,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
  },
  mem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  line: { borderTopWidth: 1, borderTopColor: colors.line },
  mav: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.tint2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mavDark: { backgroundColor: colors.ink },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pick: { paddingHorizontal: 14, paddingBottom: 12 },
  privacy: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginTop: 8,
  },
  ibox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summary: {
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    overflow: 'hidden',
  },
  summaryRing: {
    position: 'absolute',
    right: -30,
    top: -30,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  chip: {
    height: 24,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
    justifyContent: 'center',
  },
  note: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'flex-start',
    marginVertical: 10,
    marginHorizontal: 6,
  },
  out: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  outRing: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: colors.tint2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
