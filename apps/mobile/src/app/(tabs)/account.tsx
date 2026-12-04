import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import {
  ChevronRight,
  FileText,
  Headphones,
  Image as ImageIcon,
  LogOut,
  type LucideIcon,
  MapPin,
  MessageCircle,
  ReceiptIndianRupee,
  Shield,
  Trash2,
  User,
} from 'lucide-react-native';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Icon, T } from '@/components/ui';
import { signOut, useSession } from '@/features/data/auth';
import { useAddresses, useProfile } from '@/features/data/queries';
import { displayPhone, initials } from '@/lib/format';
import { colors, gradients, radius, shadow } from '@/theme/tokens';

function Row({
  icon,
  label,
  detail,
  onPress,
  chevron = true,
  testID,
}: {
  icon: LucideIcon;
  label: string;
  detail?: string;
  onPress: () => void;
  chevron?: boolean;
  testID?: string;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.row} testID={testID}>
      <Icon as={icon} size={22} />
      <T size={15} weight="medium" style={{ flex: 1 }}>
        {label}
      </T>
      {detail ? (
        <T size={12} weight="medium" color={colors.ink2}>
          {detail}
        </T>
      ) : null}
      {chevron ? <Icon as={ChevronRight} size={18} color={colors.ink2} /> : null}
    </Pressable>
  );
}

function Tile({ icon, label, onPress }: { icon: LucideIcon; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.tile}>
      <Icon as={icon} size={26} color={colors.deep} />
      <T size={13} weight="semibold">
        {label}
      </T>
    </Pressable>
  );
}

/** Account (ANDROID §4.9, design 20). */
export default function AccountScreen() {
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const signedIn = Boolean(session);
  const profile = useProfile(signedIn);
  const addresses = useAddresses(signedIn);
  const version = Constants.expoConfig?.version ?? '';
  const name = profile.data?.fullName;
  const phone = profile.data?.phone ?? session?.user.phone ?? null;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.surface }}
      contentContainerStyle={{ paddingBottom: 40 }}
    >
      <LinearGradient
        colors={gradients.accountTop}
        style={[styles.top, { paddingTop: insets.top + 24 }]}
      >
        <View style={styles.avatar}>
          {signedIn && initials(name) ? (
            <T size={32} weight="bold" color={colors.deep}>
              {initials(name)}
            </T>
          ) : (
            <Icon as={User} size={40} color={colors.deep} />
          )}
        </View>
        {signedIn ? (
          <>
            <T size={22} weight="bold" style={{ marginTop: 12 }} testID="account-name">
              {name || 'Add your name'}
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <T size={13} color={colors.ink2}>
                {displayPhone(phone)} ·
              </T>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/profile')}
                hitSlop={8}
              >
                <T size={13} weight="semibold" color={colors.deep}>
                  Edit
                </T>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <T size={20} weight="bold" style={{ marginTop: 12 }}>
              Welcome to SAMKRUSHI
            </T>
            <T size={13} color={colors.ink2} style={{ marginBottom: 14 }}>
              Log in to save addresses and check out.
            </T>
            <Button
              label="Log in or sign up"
              onPress={() =>
                router.push({ pathname: '/login', params: { returnTo: '/(tabs)/account' } })
              }
              style={{ alignSelf: 'stretch', marginHorizontal: 16 }}
              testID="account-login"
            />
          </>
        )}
      </LinearGradient>

      <View style={styles.tiles}>
        <Tile
          icon={ReceiptIndianRupee}
          label="Your orders"
          onPress={() => router.navigate('/(tabs)/orders')}
        />
        <Tile
          icon={MapPin}
          label="Addresses"
          onPress={() =>
            signedIn
              ? router.push('/addresses')
              : router.push({ pathname: '/login', params: { returnTo: '/addresses' } })
          }
        />
        <Tile icon={Headphones} label="Need help?" onPress={() => router.push('/help')} />
      </View>

      {signedIn ? (
        <View style={styles.card}>
          <T size={16} weight="bold" style={styles.cardTitle}>
            Your information
          </T>
          <Row
            icon={MapPin}
            label="Address book"
            detail={addresses.data ? `${addresses.data.length} saved` : undefined}
            onPress={() => router.push('/addresses')}
            testID="account-addresses"
          />
          <Row
            icon={ReceiptIndianRupee}
            label="Order history"
            onPress={() => router.navigate('/(tabs)/orders')}
          />
          <Row
            icon={MessageCircle}
            label="Support chats"
            onPress={() => router.push('/support')}
            testID="account-support"
          />
          <Row
            icon={Trash2}
            label="Delete account"
            onPress={() => router.push('/delete-account')}
            testID="account-delete"
          />
        </View>
      ) : null}

      <View style={styles.card}>
        <T size={16} weight="bold" style={styles.cardTitle}>
          Other information
        </T>
        <Row icon={Headphones} label="Help & support" onPress={() => router.push('/help')} />
        <Row
          icon={Shield}
          label="Privacy policy"
          onPress={() => router.push({ pathname: '/policy/[type]', params: { type: 'privacy' } })}
        />
        <Row
          icon={FileText}
          label="Terms of service"
          onPress={() => router.push({ pathname: '/policy/[type]', params: { type: 'terms' } })}
        />
        <Row icon={ImageIcon} label="Image credits" onPress={() => router.push('/credits')} />
        {signedIn ? (
          <Row
            icon={LogOut}
            label="Log out"
            chevron={false}
            testID="account-logout"
            onPress={() =>
              Alert.alert('Log out?', 'Your cart stays on this phone.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Log out', style: 'destructive', onPress: () => void signOut() },
              ])
            }
          />
        ) : null}
      </View>
      <T size={12} color={colors.ink2} style={{ textAlign: 'center', marginTop: 20 }}>
        SAMKRUSHI v{version}
      </T>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'center', paddingBottom: 20 },
  avatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.pure,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  tiles: { flexDirection: 'row', gap: 10, paddingHorizontal: 12, marginTop: 4 },
  tile: {
    flex: 1,
    backgroundColor: colors.pure,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    paddingVertical: 16,
    gap: 8,
  },
  card: {
    backgroundColor: colors.pure,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    marginHorizontal: 12,
    marginTop: 12,
  },
  cardTitle: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 15,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
});
