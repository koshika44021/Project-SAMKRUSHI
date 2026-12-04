import { ORDER_STATUS_LABELS, SUPPORT_TOPIC_LABELS, type SupportTopic } from '@samkrushi/shared';
import { type Href, router } from 'expo-router';
import {
  ChevronRight,
  type LucideIcon,
  MessageCircle,
  Package,
  Phone,
  Truck,
  User,
  Wallet,
} from 'lucide-react-native';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OrderThumbs } from '@/components/order-parts';
import { AppBar, Card, Icon, T } from '@/components/ui';
import { useSession } from '@/features/data/auth';
import { useOrderList } from '@/features/data/checkout';
import { useAppConfig } from '@/features/data/queries';
import { rupees } from '@/lib/format';
import { colors, radius } from '@/theme/tokens';

const TOPICS: { topic: SupportTopic; icon: LucideIcon }[] = [
  { topic: 'delivery_slots', icon: Truck },
  { topic: 'missing_damaged', icon: Package },
  { topic: 'payments_refunds', icon: Wallet },
  { topic: 'account_addresses', icon: User },
];

/**
 * Help & support (ANDROID §4.20, design 23; decisions 43 and 45). Topics
 * open a new ticket; "Chat with us" is the ticket list. Contacts come from
 * the server config (DEV placeholders until the founders provide them).
 */
export default function HelpScreen() {
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const signedIn = Boolean(session);
  const config = useAppConfig();
  const orders = useOrderList('all', signedIn);
  const support = config.data?.config.support;
  const recent = orders.data?.[0] ?? null;

  /** Ticket screens need an account; guests sign in first and come back. */
  const go = (href: Href) => {
    if (signedIn) router.push(href);
    else router.push({ pathname: '/login', params: { returnTo: '/help' } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface, paddingTop: insets.top }}>
      <AppBar title="Help & support" onBack={() => router.back()} line />
      <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 32 }}>
        {recent ? (
          <View style={styles.recent} testID="help-recent-order">
            <T size={14} color="rgba(255,255,255,0.7)">
              Recent order
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
              <OrderThumbs keys={recent.imageKeys.slice(0, 2)} size={56} />
              <View style={{ flex: 1 }}>
                <T size={19} weight="bold" color={colors.pure} numberOfLines={1}>
                  #{recent.orderNumber}
                </T>
                <T size={14} color="rgba(255,255,255,0.75)">
                  {ORDER_STATUS_LABELS[recent.status]} · {rupees(recent.totalPaise)}
                </T>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: '/support/new',
                    params: {
                      orderId: recent.id,
                      orderNumber: recent.orderNumber,
                      topic: 'missing_damaged',
                    },
                  })
                }
                style={[styles.pill, { backgroundColor: colors.orange }]}
                testID="help-report-issue"
              >
                <T size={15} weight="semibold" color={colors.pure}>
                  Report an issue
                </T>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push(`/order/${recent.id}`)}
                style={[styles.pill, { backgroundColor: colors.pure }]}
              >
                <T size={15} weight="semibold">
                  Track
                </T>
              </Pressable>
            </View>
          </View>
        ) : null}

        <Card>
          <T size={18} weight="bold" style={{ padding: 16, paddingBottom: 4 }}>
            Help topics
          </T>
          {TOPICS.map(({ topic, icon }, index) => (
            <Pressable
              key={topic}
              accessibilityRole="button"
              onPress={() => go({ pathname: '/support/new', params: { topic } })}
              style={[
                styles.topic,
                index ? { borderTopWidth: 1, borderTopColor: colors.line } : null,
              ]}
              testID={`help-topic-${topic}`}
            >
              <Icon as={icon} size={24} />
              <T size={16} weight="medium" style={{ flex: 1 }}>
                {SUPPORT_TOPIC_LABELS[topic]}
              </T>
              <Icon as={ChevronRight} size={18} color={colors.ink2} />
            </Pressable>
          ))}
        </Card>

        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => go('/support')}
            style={styles.tile}
            testID="help-chat"
          >
            <Icon as={MessageCircle} size={28} color={colors.deep} />
            <T size={15} weight="semibold">
              Chat with us
            </T>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !support?.phone }}
            disabled={!support?.phone}
            onPress={() => void Linking.openURL(`tel:${support?.phone ?? ''}`)}
            style={[styles.tile, !support?.phone ? { opacity: 0.5 } : null]}
          >
            <Icon as={Phone} size={28} color={colors.deep} />
            <T size={15} weight="semibold">
              Call us
            </T>
          </Pressable>
        </View>
        {support?.hours ? (
          <T size={13} color={colors.ink2} style={{ textAlign: 'center' }}>
            Support hours: {support.hours}
          </T>
        ) : null}
        {support?.email ? (
          <T size={13} color={colors.ink2} style={{ textAlign: 'center' }}>
            Email: {support.email}
          </T>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  recent: { backgroundColor: colors.ink, borderRadius: radius.card, padding: 18, gap: 14 },
  pill: { borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 11 },
  topic: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  tile: {
    flex: 1,
    backgroundColor: colors.pure,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    paddingVertical: 20,
    gap: 8,
  },
});
