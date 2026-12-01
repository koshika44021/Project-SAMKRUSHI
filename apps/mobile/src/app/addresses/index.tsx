import type { Address } from '@samkrushi/shared';
import { router } from 'expo-router';
import {
  AlertCircle,
  Briefcase,
  ChevronRight,
  Home,
  type LucideIcon,
  MapPin,
  Plus,
} from 'lucide-react-native';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StateView } from '@/components/blocks';
import { AppBar, Card, Icon, IconBox, T, Tag } from '@/components/ui';
import { useArchiveAddress, useAddresses, useSaveAddress } from '@/features/data/queries';
import { useSession } from '@/features/data/auth';
import { displayPhone } from '@/lib/format';
import { colors } from '@/theme/tokens';

const LABEL_ICON: Record<Address['label'], LucideIcon> = {
  home: Home,
  work: Briefcase,
  other: MapPin,
};
const LABEL_TEXT: Record<Address['label'], string> = { home: 'Home', work: 'Work', other: 'Other' };

/** Address book (ANDROID §4.10, design 21). Remove = soft archive (decision 25). */
export default function AddressBook() {
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const addresses = useAddresses(Boolean(session));
  const save = useSaveAddress();
  const archive = useArchiveAddress();
  const list = addresses.data ?? [];

  const confirmDelete = (a: Address) =>
    Alert.alert(
      'Delete this address?',
      `${LABEL_TEXT[a.label]} – ${a.line1}. Past orders keep their own copy.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () =>
            archive.mutate(
              { addressId: a.id, expectedVersion: a.version },
              {
                onError: () =>
                  Alert.alert(
                    'Could not delete',
                    'This address changed elsewhere. Pull to refresh and try again.',
                  ),
              },
            ),
        },
      ],
    );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <AppBar
        title="Address book"
        subtitle={
          addresses.data
            ? `${list.length} saved ${list.length === 1 ? 'address' : 'addresses'}`
            : undefined
        }
        onBack={() => router.back()}
        line
      />
      <ScrollView
        style={{ backgroundColor: colors.surface }}
        contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: insets.bottom + 24 }}
      >
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/addresses/edit')}
          testID="address-add"
        >
          <Card style={styles.addCard}>
            <Icon as={Plus} size={22} color={colors.deep} />
            <T size={16} weight="semibold" color={colors.deep} style={{ flex: 1 }}>
              Add new address
            </T>
            <Icon as={ChevronRight} size={20} color={colors.deep} />
          </Card>
        </Pressable>

        {addresses.isError ? (
          <StateView
            icon={MapPin}
            title="Couldn't load addresses"
            body="Please check your connection and try again."
            action={{ label: 'Try again', onPress: () => void addresses.refetch() }}
          />
        ) : addresses.data && list.length === 0 ? (
          <View style={{ height: 360 }}>
            <StateView
              icon={MapPin}
              title="No saved addresses"
              body="Add an address to check out faster."
            />
          </View>
        ) : (
          list.map((a) => (
            <Card key={a.id} style={styles.card}>
              <View style={{ flexDirection: 'row', gap: 14 }}>
                <IconBox icon={LABEL_ICON[a.label]} size={44} />
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <T size={17} weight="bold">
                      {LABEL_TEXT[a.label]}
                    </T>
                    {a.isDefault ? <Tag label="DEFAULT" tone="or" /> : null}
                  </View>
                  <T size={14} color={colors.ink2} style={{ lineHeight: 20 }}>
                    {[a.line1, a.line2, a.landmark, a.locality, `${a.city} ${a.pinCode}`]
                      .filter(Boolean)
                      .join(', ')}
                  </T>
                  <T size={14}>
                    {a.recipientName} · {displayPhone(a.contactPhone)}
                  </T>
                  {a.serviceability !== 'serviceable' ? (
                    <View
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}
                    >
                      <Icon as={AlertCircle} size={16} color={colors.deep} />
                      <T size={13} weight="semibold" color={colors.deep}>
                        {a.serviceability === 'suspended'
                          ? 'Deliveries are paused here'
                          : "We don't deliver here yet"}
                      </T>
                    </View>
                  ) : null}
                  <View style={styles.actions}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        router.push({ pathname: '/addresses/edit', params: { id: a.id } })
                      }
                      hitSlop={8}
                    >
                      <T size={15} weight="semibold" color={colors.deep}>
                        Edit
                      </T>
                    </Pressable>
                    {!a.isDefault ? (
                      <Pressable
                        accessibilityRole="button"
                        hitSlop={8}
                        onPress={() => save.mutate({ action: 'set_default', addressId: a.id })}
                      >
                        <T size={15} weight="semibold">
                          Set as default
                        </T>
                      </Pressable>
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      hitSlop={8}
                      onPress={() => confirmDelete(a)}
                    >
                      <T size={15} weight="semibold" color={colors.ink3}>
                        Delete
                      </T>
                    </Pressable>
                  </View>
                </View>
              </View>
            </Card>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  addCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18 },
  card: { padding: 16 },
  actions: { flexDirection: 'row', gap: 26, marginTop: 10 },
});
