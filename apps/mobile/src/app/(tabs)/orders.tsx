import type { OrderListItem } from '@samkrushi/shared';
import { router } from 'expo-router';
import {
  ChevronRight,
  CircleHelp,
  KeyRound,
  Package,
  ReceiptIndianRupee,
} from 'lucide-react-native';
import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StateView } from '@/components/blocks';
import { OrderStatusPill, OrderThumbs, paymentLine } from '@/components/order-parts';
import { PendingCheckoutBanner } from '@/components/pending-checkout-banner';
import { Icon, RoundButton, T } from '@/components/ui';
import { useSession } from '@/features/data/auth';
import { type OrderGroup, useOrderList } from '@/features/data/checkout';
import { useAppConfig } from '@/features/data/queries';
import { dateTimeIst, dayLabel, rupees, slotShort } from '@/lib/format';
import { colors, radius } from '@/theme/tokens';

const GROUPS: { key: OrderGroup; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'cancelled', label: 'Cancelled' },
];

/** "Arriving tomorrow, 6–8 AM", "Delivered on 8 Dec, 7:12 AM", "Cancelled on 24 Nov · …". */
function whenLine(item: OrderListItem, today: string | null): string {
  const ended = item.status === 'cancelled' || item.status === 'returned';
  if (item.status === 'pending_payment') return 'Waiting for payment';
  if (ended) {
    const paid = paymentLine(item.paymentStatus, item.refundStatus);
    return `Cancelled${item.cancelledAt ? ` on ${dateTimeIst(item.cancelledAt).split(',')[0]}` : ''}${paid ? ` · ${paid.toLowerCase()}` : ''}`;
  }
  if (item.status === 'delivered') {
    return item.deliveredAt ? `Delivered on ${dateTimeIst(item.deliveredAt)}` : 'Delivered';
  }
  const day = dayLabel(item.delivery.date, today);
  const dayText =
    day.toLowerCase() === 'today' || day.toLowerCase() === 'tomorrow' ? day.toLowerCase() : day;
  return `Arriving ${dayText}, ${slotShort(item.delivery.startsAt, item.delivery.endsAt)}`;
}

/**
 * My orders (ANDROID §4.16; design m2-app 13, compact): the customer's own
 * orders from the server with their packs. Cancellation and "Get help" live
 * on the order screen (Phase 8).
 */
export default function OrdersScreen() {
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const [group, setGroup] = useState<OrderGroup>('all');
  const orders = useOrderList(group, Boolean(session));
  const config = useAppConfig();
  const today = config.data?.serverBusinessDate ?? null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.white, paddingTop: insets.top }}>
      <View style={styles.head}>
        <T size={20} weight="bold" style={{ letterSpacing: -0.3 }} accessibilityRole="header">
          My orders
        </T>
        <RoundButton
          icon={CircleHelp}
          label="Help"
          onPress={() => router.push('/help')}
          size={34}
        />
      </View>
      {!session ? (
        <StateView
          icon={ReceiptIndianRupee}
          title="Log in to see your orders"
          body="Your orders appear here after you place one."
          action={{
            label: 'Log in',
            onPress: () =>
              router.push({ pathname: '/login', params: { returnTo: '/(tabs)/orders' } }),
          }}
        />
      ) : (
        <>
          <View style={styles.chips}>
            {GROUPS.map((g) => (
              <Pressable
                key={g.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: group === g.key }}
                onPress={() => setGroup(g.key)}
                style={[styles.chip, group === g.key ? styles.chipOn : null]}
                testID={`orders-${g.key}`}
              >
                <T size={12.5} weight="medium" color={group === g.key ? colors.pure : colors.ink}>
                  {g.label}
                </T>
              </Pressable>
            ))}
          </View>
          <View style={{ flex: 1, backgroundColor: colors.surface }}>
            <PendingCheckoutBanner />
            {orders.isLoading ? (
              <ActivityIndicator color={colors.orange} style={{ marginTop: 40 }} />
            ) : !orders.data?.length ? (
              <StateView
                icon={ReceiptIndianRupee}
                title="No orders yet"
                body="Your orders will appear here once you place one."
                action={{ label: 'Start shopping', onPress: () => router.navigate('/(tabs)') }}
              />
            ) : (
              <FlatList
                data={orders.data}
                keyExtractor={(o) => o.id}
                contentContainerStyle={{ padding: 10, gap: 8, paddingBottom: 100 }}
                refreshControl={
                  <RefreshControl
                    refreshing={orders.isRefetching}
                    onRefresh={() => void orders.refetch()}
                  />
                }
                renderItem={({ item }) => <OrderCard item={item} today={today} />}
              />
            )}
          </View>
        </>
      )}
    </View>
  );
}

function OrderCard({ item, today }: { item: OrderListItem; today: string | null }) {
  const ended = item.status === 'cancelled' || item.status === 'returned';
  const help = item.status === 'delivered' || item.status === 'delivery_failed';
  const open = () => router.push(`/order/${item.id}`);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={open}
      style={styles.card}
      testID={`order-card-${item.orderNumber}`}
    >
      <View style={styles.top}>
        <View style={{ flex: 1 }}>
          <T size={13.5} weight="bold">
            #{item.orderNumber}
          </T>
          <T size={11.5} color={colors.ink2}>
            {whenLine(item, today)}
          </T>
        </View>
        <OrderStatusPill status={item.status} />
      </View>
      <View style={styles.row}>
        {item.packs.length ? (
          <View style={styles.packChips}>
            {item.packs.map((pack) => (
              <View key={pack.packType} style={styles.packChip}>
                <Icon as={Package} size={13} color={colors.deep} strokeWidth={2.2} />
                <T size={11.5} weight="medium" color={colors.deep}>
                  {`${pack.name} · ${pack.itemCount}`}
                </T>
              </View>
            ))}
          </View>
        ) : (
          <>
            <OrderThumbs keys={item.imageKeys} size={36} />
            <T size={12} color={colors.ink2} style={{ flex: 1 }}>
              {item.itemCount} {item.itemCount === 1 ? 'item' : 'items'}
            </T>
          </>
        )}
        <T size={13.5} weight="bold">
          {rupees(item.totalPaise)}
        </T>
        <Icon as={ChevronRight} size={15} />
      </View>
      {!ended ? (
        <View style={styles.foot}>
          {item.status === 'pending_payment' ? (
            <T size={12.5} weight="semibold" color={colors.deep}>
              Complete payment
            </T>
          ) : help ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() =>
                router.push({
                  pathname: '/support/new',
                  params: { orderId: item.id, orderNumber: item.orderNumber },
                })
              }
            >
              <T size={12.5} weight="semibold" color={colors.deep}>
                Get help
              </T>
            </Pressable>
          ) : (
            <>
              {item.status === 'out_for_delivery' ? (
                <View style={styles.link}>
                  <Icon as={KeyRound} size={13} color={colors.deep} strokeWidth={2.2} />
                  <T size={12.5} weight="semibold" color={colors.deep}>
                    Delivery code
                  </T>
                </View>
              ) : null}
              <T size={12.5} weight="semibold" color={colors.deep}>
                Track order
              </T>
            </>
          )}
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 2,
  },
  chips: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    flexWrap: 'wrap',
  },
  chip: {
    height: 30,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    backgroundColor: colors.pure,
  },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  card: {
    backgroundColor: colors.pure,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.line,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 8 },
  packChips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  packChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 26,
    paddingHorizontal: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.tint,
    borderWidth: 1,
    borderColor: 'rgba(249,128,41,0.35)',
  },
  foot: {
    flexDirection: 'row',
    gap: 16,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 8,
  },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
