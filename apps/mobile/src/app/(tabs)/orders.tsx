import { router } from 'expo-router';
import { ChevronRight, CircleHelp, ReceiptIndianRupee } from 'lucide-react-native';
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

/**
 * My orders (ANDROID §4.16, design 18): the customer's own orders from the
 * server, grouped active / delivered / cancelled. The delivery code (Phase 7)
 * and reorder / support actions (Phase 8) are added in their phases.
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
        <T size={28} weight="bold" accessibilityRole="header">
          My orders
        </T>
        <RoundButton icon={CircleHelp} label="Help" onPress={() => router.push('/help')} />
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
                <T size={14} weight="medium" color={group === g.key ? colors.pure : colors.ink}>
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
                contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 110 }}
                refreshControl={
                  <RefreshControl
                    refreshing={orders.isRefetching}
                    onRefresh={() => void orders.refetch()}
                  />
                }
                renderItem={({ item }) => {
                  const ended = item.status === 'cancelled' || item.status === 'returned';
                  const day = dayLabel(item.delivery.date, today);
                  const sub =
                    item.status === 'pending_payment'
                      ? 'Waiting for payment'
                      : ended
                        ? `Cancelled${item.cancelledAt ? ` on ${dateTimeIst(item.cancelledAt).split(',')[0]}` : ''}${paymentLine(item.paymentStatus, item.refundStatus) ? ` · ${paymentLine(item.paymentStatus, item.refundStatus)}` : ''}`
                        : item.status === 'delivered'
                          ? 'Delivered'
                          : `Arriving ${day.toLowerCase() === 'today' || day.toLowerCase() === 'tomorrow' ? day.toLowerCase() : day}, ${slotShort(item.delivery.startsAt, item.delivery.endsAt)}`;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => router.push(`/order/${item.id}`)}
                      style={styles.card}
                      testID={`order-card-${item.orderNumber}`}
                    >
                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        <View style={{ flex: 1 }}>
                          <T size={18} weight="bold">
                            #{item.orderNumber}
                          </T>
                          <T size={14} color={colors.ink2}>
                            {sub}
                          </T>
                        </View>
                        <View>
                          <OrderStatusPill status={item.status} />
                        </View>
                      </View>
                      <View style={styles.row}>
                        <OrderThumbs keys={item.imageKeys} size={46} />
                        <T size={14} color={colors.ink2} style={{ flex: 1 }}>
                          {item.itemCount} {item.itemCount === 1 ? 'item' : 'items'}
                        </T>
                        <T size={17} weight="bold">
                          {rupees(item.totalPaise)}
                        </T>
                        <Icon as={ChevronRight} size={20} />
                      </View>
                      {!ended && item.status !== 'delivered' ? (
                        <View style={styles.actions}>
                          <T size={14} weight="semibold" color={colors.deep}>
                            {item.status === 'pending_payment'
                              ? 'Complete payment'
                              : item.status === 'out_for_delivery'
                                ? 'Delivery code · Track order'
                                : 'Track order'}
                          </T>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                }}
              />
            )}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  chips: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexWrap: 'wrap',
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 7,
    backgroundColor: colors.pure,
  },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  card: {
    backgroundColor: colors.pure,
    borderRadius: radius.card,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  actions: { borderTopWidth: 1, borderTopColor: colors.line, marginTop: 14, paddingTop: 12 },
});
