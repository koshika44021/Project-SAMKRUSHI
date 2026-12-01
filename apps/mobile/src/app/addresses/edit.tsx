import { type Address, addressFieldsSchema, type AddressLabel } from '@samkrushi/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { Briefcase, Home, type LucideIcon, MapPin } from 'lucide-react-native';
import { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Field } from '@/components/blocks';
import { AppBar, Button, Icon, T } from '@/components/ui';
import { useSession } from '@/features/data/auth';
import { useAddresses, useProfile, useSaveAddress } from '@/features/data/queries';
import { ApiClientError } from '@/lib/api';
import { colors, radius } from '@/theme/tokens';

const LABELS: { key: AddressLabel; text: string; icon: LucideIcon }[] = [
  { key: 'home', text: 'Home', icon: Home },
  { key: 'work', text: 'Work', icon: Briefcase },
  { key: 'other', text: 'Other', icon: MapPin },
];

type Form = {
  label: AddressLabel;
  line1: string;
  locality: string;
  landmark: string;
  city: string;
  state: string;
  pinCode: string;
  recipientName: string;
  contactPhone: string;
  makeDefault: boolean;
};

/**
 * Add / edit address (ANDROID §4.10, design 22). The server normalises the
 * input and reruns the serviceability check on every save. "State" is added
 * to the design because the address model requires it (master §5).
 */
export default function AddressScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { session } = useSession();
  const addresses = useAddresses(Boolean(session));
  const profile = useProfile(Boolean(session));
  if (addresses.isLoading || profile.isLoading) {
    return <View style={{ flex: 1, backgroundColor: colors.white }} />;
  }
  const existing = id ? addresses.data?.find((a) => a.id === id) : undefined;
  const initial: Form = existing
    ? {
        label: existing.label,
        line1: existing.line1,
        locality: existing.locality,
        landmark: existing.landmark ?? '',
        city: existing.city,
        state: existing.state,
        pinCode: existing.pinCode,
        recipientName: existing.recipientName,
        contactPhone: existing.contactPhone.replace(/^\+91/, ''),
        makeDefault: existing.isDefault,
      }
    : {
        label: 'home',
        line1: '',
        locality: '',
        landmark: '',
        city: '',
        state: '',
        pinCode: '',
        recipientName: profile.data?.fullName ?? '',
        contactPhone: (profile.data?.phone ?? '').replace(/^\+91/, ''),
        makeDefault: !addresses.data?.length,
      };
  return <AddressForm key={existing?.id ?? 'new'} initial={initial} existing={existing} />;
}

function AddressForm({ initial, existing }: { initial: Form; existing: Address | undefined }) {
  const insets = useSafeAreaInsets();
  const save = useSaveAddress();
  const [form, setForm] = useState<Form>(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});

  const set = (key: keyof Form) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const submit = () => {
    const parsed = addressFieldsSchema.safeParse({ ...form, line2: '' });
    if (!parsed.success) {
      const next: Partial<Record<keyof Form, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof Form;
        if (!next[key]) next[key] = key === 'pinCode' ? 'Enter a 6-digit PIN' : issue.message;
      }
      setErrors(next);
      return;
    }
    const request = existing
      ? {
          action: 'update' as const,
          addressId: existing.id,
          expectedVersion: existing.version,
          address: parsed.data,
        }
      : { action: 'create' as const, address: parsed.data };
    save.mutate(request, {
      onSuccess: (data) => {
        if (data.serviceability && data.serviceability.result !== 'serviceable') {
          Alert.alert(
            'Address saved',
            data.serviceability.result === 'suspended'
              ? 'Deliveries to this area are paused for now.'
              : "We don't deliver to this PIN code yet. You can still keep the address.",
          );
        }
        router.back();
      },
      onError: (e) => {
        if (e instanceof ApiClientError && e.fieldErrors.length) {
          const next: Partial<Record<keyof Form, string>> = {};
          for (const f of e.fieldErrors) {
            const key = f.field.split('.').pop() as keyof Form;
            next[key] = f.message;
          }
          setErrors(next);
        } else {
          Alert.alert(
            'Could not save',
            e instanceof ApiClientError && e.code === 'CONFLICT'
              ? e.message
              : 'Please check your connection and try again.',
          );
        }
      },
    });
  };

  return (
    <KeyboardAvoidingView style={[styles.screen, { paddingTop: insets.top }]} behavior="height">
      <AppBar title={existing ? 'Edit address' : 'Add address'} onBack={() => router.back()} line />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 30 }}
      >
        <View>
          <T size={12} weight="medium" color={colors.ink2} style={{ marginBottom: 8 }}>
            Save address as
          </T>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {LABELS.map((l) => {
              const on = form.label === l.key;
              return (
                <Pressable
                  key={l.key}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => setForm((f) => ({ ...f, label: l.key }))}
                  style={[styles.chip, on ? styles.chipOn : null]}
                >
                  <Icon as={l.icon} size={18} color={on ? colors.deep : colors.ink} />
                  <T
                    size={15}
                    weight={on ? 'semibold' : 'medium'}
                    color={on ? colors.deep : colors.ink}
                  >
                    {l.text}
                  </T>
                </Pressable>
              );
            })}
          </View>
        </View>
        <Field
          label="Flat / house no. & building"
          value={form.line1}
          onChangeText={set('line1')}
          error={errors.line1}
          testID="addr-line1"
        />
        <Field
          label="Street & area"
          value={form.locality}
          onChangeText={set('locality')}
          error={errors.locality}
          testID="addr-locality"
        />
        <Field
          label="Landmark (optional)"
          value={form.landmark}
          onChangeText={set('landmark')}
          placeholder="e.g. Near Metro pillar 1720"
        />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Field
            label="City"
            value={form.city}
            onChangeText={set('city')}
            error={errors.city}
            containerStyle={{ flex: 1 }}
            testID="addr-city"
          />
          <Field
            label="PIN code"
            value={form.pinCode}
            onChangeText={(v) => set('pinCode')(v.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            maxLength={6}
            error={errors.pinCode}
            containerStyle={{ flex: 1 }}
            testID="addr-pin"
          />
        </View>
        <Field
          label="State"
          value={form.state}
          onChangeText={set('state')}
          error={errors.state}
          testID="addr-state"
        />
        <Field
          label="Receiver name"
          value={form.recipientName}
          onChangeText={set('recipientName')}
          error={errors.recipientName}
          testID="addr-recipient"
        />
        <Field
          label="Receiver phone"
          value={form.contactPhone}
          onChangeText={(v) => set('contactPhone')(v.replace(/[^\d+ ]/g, ''))}
          keyboardType="phone-pad"
          error={errors.contactPhone}
          leading={
            <T size={15} weight="semibold">
              +91
            </T>
          }
        />
        <View style={styles.toggle}>
          <T size={15} weight="medium" style={{ flex: 1 }}>
            Make this my default address
          </T>
          <Switch
            value={form.makeDefault}
            onValueChange={(v) => setForm((f) => ({ ...f, makeDefault: v }))}
            trackColor={{ true: colors.orange, false: colors.lineStrong }}
            thumbColor={colors.pure}
            accessibilityLabel="Make this my default address"
          />
        </View>
      </ScrollView>
      <View style={[styles.foot, { paddingBottom: insets.bottom + 10 }]}>
        <Button label="Save address" loading={save.isPending} onPress={submit} testID="addr-save" />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.pure,
  },
  chipOn: { backgroundColor: colors.tint, borderColor: 'rgba(249,128,41,0.35)' },
  toggle: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  foot: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.pure,
  },
});
