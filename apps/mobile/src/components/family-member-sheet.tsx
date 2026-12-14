import {
  AGE_GROUP_LABELS,
  AGE_GROUPS,
  type AgeGroup,
  FAMILY_RULES,
  type HouseholdMember,
  memberDisplayName,
} from '@samkrushi/shared';
import { Baby, type LucideIcon, Smile, User } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRemoveFamilyMember, useSaveFamilyMember } from '@/features/data/family';
import { ApiClientError } from '@/lib/api';
import { colors } from '@/theme/tokens';
import { Field, Sheet } from './blocks';
import { Button, Icon, T } from './ui';

const AGE_ICONS: Record<AgeGroup, LucideIcon> = { child: Baby, teen: Smile, adult: User };

/** The server's message for a failed save or removal, or a generic one. */
export function familyErrorText(error: unknown): string {
  return error instanceof ApiClientError
    ? error.message
    : 'Something went wrong. Please try again.';
}

/** Age group cards with a radio (designs m2-app 01 and 03; decisions 83, 92). */
export function AgeGroupOptions({
  value,
  onChange,
  disabled = false,
  testIDPrefix,
}: {
  value: AgeGroup | null;
  onChange: (group: AgeGroup) => void;
  disabled?: boolean;
  testIDPrefix: string;
}) {
  return (
    <View accessibilityRole="radiogroup" style={{ gap: 6 }}>
      {AGE_GROUPS.map((group) => {
        const on = group === value;
        const { label, years } = AGE_GROUP_LABELS[group];
        return (
          <Pressable
            key={group}
            accessibilityRole="radio"
            accessibilityLabel={`${label}, ${years}`}
            accessibilityState={{ checked: on, disabled }}
            disabled={disabled}
            onPress={() => onChange(group)}
            style={[styles.age, on ? styles.ageOn : null]}
            testID={`${testIDPrefix}-${group}`}
          >
            <View style={styles.ibox}>
              <Icon as={AGE_ICONS[group]} size={18} color={colors.deep} />
            </View>
            <View style={{ flex: 1 }}>
              <T size={13.5} weight="semibold">
                {label}
              </T>
              <T size={11.5} color={colors.ink2}>
                {years}
              </T>
            </View>
            <View style={[styles.radio, on ? styles.radioOn : null]} />
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Add or change a family member (design m2-app 03, ADR-0019 §4): an optional
 * name ("Member N" when empty) and an age group. Members other than Member 1
 * can be removed after a confirmation. Give it a new `key` for each opening
 * so every opening starts from the saved values.
 */
export function FamilyMemberSheet({
  visible,
  onClose,
  member,
  position,
}: {
  visible: boolean;
  onClose: () => void;
  /** The member to change, or null to add one. */
  member: HouseholdMember | null;
  /** 1-based place in the list; for a new member, the next place. */
  position: number;
}) {
  const save = useSaveFamilyMember();
  const remove = useRemoveFamilyMember();
  const [name, setName] = useState(member?.displayName ?? '');
  const [ageGroup, setAgeGroup] = useState<AgeGroup | null>(member?.ageGroup ?? null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const holder = member?.isAccountHolder ?? false;
  const shownName = member ? memberDisplayName(member, position) : `Member ${position}`;

  const submit = async () => {
    if (!ageGroup) return;
    setError(null);
    try {
      await save.mutateAsync(
        member
          ? { memberId: member.id, expectedVersion: member.version, displayName: name, ageGroup }
          : { displayName: name, ageGroup },
      );
      onClose();
    } catch (e) {
      setError(familyErrorText(e));
    }
  };

  const confirmRemove = async () => {
    if (!member) return;
    setError(null);
    try {
      await remove.mutateAsync({ memberId: member.id, expectedVersion: member.version });
      onClose();
    } catch (e) {
      setError(familyErrorText(e));
    }
  };

  const errorLine = error ? (
    <T size={13} color={colors.deep} style={{ marginTop: 10 }} accessibilityLiveRegion="polite">
      {error}
    </T>
  ) : null;

  if (confirming && member) {
    return (
      <Sheet
        compact
        visible={visible}
        onClose={onClose}
        title={`Remove ${shownName}?`}
        subtitle="We'll delete their name and age group."
      >
        {errorLine}
        <View style={styles.actions}>
          <Button
            compact
            label="Keep member"
            variant="outline"
            onPress={() => {
              setError(null);
              setConfirming(false);
            }}
            style={{ flex: 1 }}
            testID="member-remove-keep"
          />
          <Button
            compact
            label="Remove"
            variant="dark"
            loading={remove.isPending}
            onPress={() => void confirmRemove()}
            style={{ flex: 1 }}
            testID="member-remove-confirm"
          />
        </View>
      </Sheet>
    );
  }

  return (
    <Sheet
      compact
      visible={visible}
      onClose={onClose}
      title={member ? 'Edit family member' : 'Add a family member'}
      subtitle="Pick an age group. The name is optional."
    >
      <Field
        compact
        label="Name (optional)"
        value={name}
        onChangeText={setName}
        placeholder={`Member ${position}`}
        maxLength={FAMILY_RULES.nameMaxLength}
        autoCapitalize="words"
        autoCorrect={false}
        returnKeyType="done"
        testID="member-name"
      />
      <T size={11} color={colors.ink2} style={{ marginTop: 4 }}>
        {`Leave it empty and we'll call ${holder ? 'you' : 'them'} Member ${position}.`}
      </T>
      <T size={12.5} weight="semibold" style={{ marginTop: 12, marginBottom: 6 }}>
        Age group *
      </T>
      <AgeGroupOptions value={ageGroup} onChange={setAgeGroup} testIDPrefix="member-age" />
      {errorLine}
      <Button
        compact
        label="Save member"
        disabled={!ageGroup}
        loading={save.isPending}
        onPress={() => void submit()}
        style={{ marginTop: 12 }}
        testID="member-save"
      />
      {member && !holder ? (
        <Button
          compact
          label="Remove member"
          variant="ghost"
          onPress={() => {
            setError(null);
            setConfirming(true);
          }}
          style={{ marginTop: 4 }}
          testID="member-remove"
        />
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  age: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.pure,
  },
  // A 2 px border; the padding drops by the extra half pixel so the card keeps its size.
  ageOn: {
    borderWidth: 2,
    borderColor: colors.orange,
    backgroundColor: colors.tint,
    paddingVertical: 9.5,
    paddingHorizontal: 11.5,
  },
  ibox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: 'rgba(0,0,0,0.25)',
    backgroundColor: colors.pure,
  },
  radioOn: { borderWidth: 7, borderColor: colors.orange },
  actions: { flexDirection: 'row', gap: 12, marginTop: 4 },
});
