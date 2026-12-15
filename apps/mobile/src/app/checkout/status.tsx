import type { OrderStatusData } from '@samkrushi/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, Home, ShieldAlert, Sun, Wallet, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StateView } from '@/components/blocks';
import { FocusStatusBar } from '@/components/focus-status-bar';
import { OrderThumbs } from '@/components/order-parts';
import { Button, Card, Icon, IconBox, T } from '@/components/ui';
import {
  openHostedCheckout,
  resumePayment,
  useInvalidateOrders,
  useOrderStatus,
} from '@/features/data/checkout';
import { useAppConfig } from '@/features/data/queries';
import { ApiClientError } from '@/lib/api';
import { dayLabel, rupees, slotLong, timeIst } from '@/lib/format';
import { useCartStore } from '@/store/cart-store';
import { useCheckoutStore } from '@/store/checkout-store';
import { colors, gradients, radius } from '@/theme/tokens';

/**
 * After the payment hand-off (ANDROID §4.14–§4.15, designs 27, 28, 16). Shows
 * ONLY what get-order-status says: confirming (polls; the server may look the
 * payment up with Razorpay), failed / not completed (order held until the
 * server's hold time, retry through resume-payment), placed, cancelled or
 * under review. The browser outcome is never treated as proof.
 */
const SLOW_AFTER_MS = 45_000;

/** Leaves checkout: Orders tab underneath, the order on top (Back lands on My orders). */
function openOrder(orderId: string) {
  router.dismissAll();
  router.navigate('/(tabs)/orders');
  router.push(`/order/${orderId}`);
}

export default function CheckoutStatusScreen() {
  const insets = useSafeAreaInsets();
  const { orderId, outcome } = useLocalSearchParams<{ orderId: string; outcome?: string }>();
  const [dismissed, setDismissed] = useState(outcome === 'dismissed');
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [retrying, setRetrying] = useState(false);
  const config = useAppConfig();
  const invalidate = useInvalidateOrders();

  const query = useOrderStatus(orderId ?? null, true);
  const order = query.data;
  const pending = order?.status === 'pending_payment';
  const attemptFailed = order?.payment.attempt === 'failed';

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);

  // Terminal state: the ordered packs become the order and leave the cart;
  // unticked packs stay (decision 66). The recovery record is done.
  useEffect(() => {
    if (!order) return;
    if (order.status === 'confirmed' || order.status === 'cancelled') {
      if (useCheckoutStore.getState().pending?.orderId === order.id)
        useCheckoutStore.getState().clear();
      if (order.status === 'confirmed') {
        useCartStore.getState().clearPacks(order.packs.map((p) => p.packType));
      }
      invalidate();
    }
  }, [order, invalidate]);

  const retry = async () => {
    if (!order) return;
    setRetrying(true);
    try {
      const action = await resumePayment(order.id);
      const result = await openHostedCheckout(action);
      setDismissed(result === 'dismissed');
      setStartedAt(Date.now());
      void query.refetch();
    } catch (error) {
      Alert.alert(
        'Payment could not open',
        error instanceof ApiClientError ? error.message : 'Please try again.',
      );
      void query.refetch();
    } finally {
      setRetrying(false);
    }
  };

  if (!order) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        {query.isError ? (
          <StateView
            icon={ShieldAlert}
            title="We couldn't load your order"
            body="Check your connection. Your payment is safe; we'll show the result as soon as we can."
            action={{ label: 'Try again', onPress: () => void query.refetch() }}
          />
        ) : (
          <ActivityIndicator color={colors.orange} />
        )}
      </View>
    );
  }

  if (
    order.status === 'confirmed' ||
    (order.status !== 'pending_payment' && order.status !== 'cancelled')
  ) {
    return <OrderPlaced order={order} today={config.data?.serverBusinessDate ?? null} />;
  }

  if (order.payment.underReview) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <StateView
          icon={ShieldAlert}
          title="We're checking your payment"
          body="Our team is reviewing this payment. You won't be charged twice. We'll update the order here."
          action={{ label: 'View order', onPress: () => openOrder(order.id) }}
        />
      </View>
    );
  }

  if (order.status === 'cancelled') {
    const charged = order.paymentStatus !== 'voided';
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <StateView
          icon={X}
          title={charged ? 'Order cancelled' : 'Payment not completed'}
          body={
            charged
              ? 'This order was cancelled. Any amount paid is refunded to your original payment method.'
              : 'The order was cancelled because payment was not completed in time. You have not been charged.'
          }
          action={{ label: 'Back to cart', onPress: () => router.replace('/cart') }}
          secondary={
            <Button label="View order" variant="ghost" onPress={() => openOrder(order.id)} />
          }
        />
      </View>
    );
  }

  // pending_payment
  const held = order.payment.reservationExpiresAt
    ? timeIst(order.payment.reservationExpiresAt)
    : null;
  if (pending && (attemptFailed || dismissed)) {
    return (
      <View style={[styles.center, { paddingTop: insets.top, paddingHorizontal: 24 }]}>
        <View style={styles.failRing}>
          <View style={styles.failDot}>
            <Icon as={X} size={34} color={colors.pure} strokeWidth={3} />
          </View>
        </View>
        <T
          size={22}
          weight="bold"
          style={{ textAlign: 'center', marginTop: 24 }}
          accessibilityRole="header"
        >
          {attemptFailed ? "Payment didn't go through" : "You haven't paid yet"}
        </T>
        <T size={15} color={colors.ink2} style={styles.body}>
          {held
            ? `Your order is held until ${held}. Try again, or use another payment method.`
            : 'Try again, or use another payment method.'}
        </T>
        {order.payment.canResume ? (
          <Button
            label="Retry payment"
            loading={retrying}
            onPress={() => void retry()}
            style={{ alignSelf: 'stretch', marginTop: 24 }}
            testID="retry-payment"
          />
        ) : null}
        <Button
          label="Back to cart"
          variant="ghost"
          onPress={() => router.replace('/cart')}
          style={{ alignSelf: 'stretch', marginTop: 8 }}
        />
      </View>
    );
  }

  const slow = now - startedAt > SLOW_AFTER_MS;
  return (
    <View style={[styles.center, { paddingTop: insets.top, paddingHorizontal: 24 }]}>
      <View style={styles.spinRing}>
        <ActivityIndicator size="large" color={colors.orange} style={StyleSheet.absoluteFill} />
        <Icon as={Wallet} size={34} color={colors.deep} />
      </View>
      <T
        size={22}
        weight="bold"
        style={{ textAlign: 'center', marginTop: 28 }}
        accessibilityRole="header"
      >
        Confirming your payment
      </T>
      <T size={15} color={colors.ink2} style={styles.body}>
        {slow
          ? "This is taking longer than usual. We'll update your order as soon as Razorpay confirms it. Don't pay again."
          : "This usually takes a few seconds. Please don't press back or pay again."}
      </T>
      <View style={styles.amount}>
        <T size={15} color={colors.ink2}>
          Amount
        </T>
        <T size={16} weight="bold" testID="status-amount">
          {rupees(order.totalPaise)}
        </T>
      </View>
      {slow ? (
        <>
          {order.payment.canResume ? (
            <Button
              label="I didn't pay — try again"
              variant="outline"
              loading={retrying}
              onPress={() => void retry()}
              style={{ alignSelf: 'stretch', marginTop: 20 }}
            />
          ) : null}
          <Button
            label="View order"
            variant="ghost"
            onPress={() => openOrder(order.id)}
            style={{ alignSelf: 'stretch', marginTop: 8 }}
          />
        </>
      ) : null}
    </View>
  );
}

function OrderPlaced({ order, today }: { order: OrderStatusData; today: string | null }) {
  const insets = useSafeAreaInsets();
  const paid =
    order.paymentMethod === 'cod'
      ? `Cash on delivery · ${rupees(order.totalPaise)}`
      : `Paid · ${rupees(order.totalPaise)}`;
  const day = dayLabel(order.delivery.date, today);
  const label = `${order.address.label[0]?.toUpperCase() ?? ''}${order.address.label.slice(1)}`;
  const itemCount = order.items.reduce((sum, i) => sum + i.quantity, 0);
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <FocusStatusBar style="light" />
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <LinearGradient
          colors={gradients.header}
          style={[styles.hero, { paddingTop: insets.top + 36 }]}
        >
          <View style={styles.checkRing}>
            <View style={styles.checkDot}>
              <Icon as={Check} size={44} color={colors.deep} strokeWidth={3} />
            </View>
          </View>
          <T
            size={30}
            weight="bold"
            color={colors.pure}
            style={{ marginTop: 22 }}
            accessibilityRole="header"
          >
            Order placed!
          </T>
          <T size={15} color={colors.pure} style={{ marginTop: 4, opacity: 0.95 }}>
            {`Your harvest is booked for ${day.toLowerCase() === 'today' || day.toLowerCase() === 'tomorrow' ? day.toLowerCase() : day}`}
          </T>
        </LinearGradient>
        <Card style={[styles.block, { marginTop: -36, padding: 18 }]}>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
            }}
          >
            <View>
              <T size={13} color={colors.ink2}>
                Order ID
              </T>
              <T size={18} weight="bold" testID="placed-order-number">
                #{order.orderNumber}
              </T>
            </View>
            <View style={styles.paidTag}>
              <T size={13} weight="semibold" color={colors.deep}>
                {paid}
              </T>
            </View>
          </View>
          <View style={styles.rule} />
          <View style={styles.infoRow}>
            <IconBox icon={Sun} size={44} />
            <View style={{ flex: 1 }}>
              <T size={13} color={colors.ink2}>
                Arriving
              </T>
              <T size={15} weight="bold">
                {`${day}, ${slotLong(order.delivery.startsAt, order.delivery.endsAt)}`}
              </T>
            </View>
          </View>
          <View style={[styles.infoRow, { marginTop: 14 }]}>
            <IconBox icon={Home} size={44} />
            <View style={{ flex: 1 }}>
              <T size={13} color={colors.ink2}>
                Delivering to
              </T>
              <T size={15} weight="bold" numberOfLines={2}>
                {`${label} · ${order.address.line1}`}
              </T>
            </View>
          </View>
        </Card>
        <Card
          style={[
            styles.block,
            { padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
          ]}
        >
          <OrderThumbs keys={order.items.map((i) => i.imageKey)} />
          <T size={14} color={colors.ink2}>
            {itemCount} {itemCount === 1 ? 'item' : 'items'}
          </T>
        </Card>
      </ScrollView>
      <View style={[styles.placedFoot, { paddingBottom: insets.bottom + 10 }]}>
        <Button
          label="Keep shopping"
          variant="outline"
          onPress={() => {
            router.dismissAll();
            router.navigate('/(tabs)');
          }}
          style={{ flex: 1 }}
        />
        <Button
          label="Track order"
          onPress={() => openOrder(order.id)}
          style={{ flex: 1 }}
          testID="track-order"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { textAlign: 'center', marginTop: 8, lineHeight: 22 },
  spinRing: {
    width: 110,
    height: 110,
    borderRadius: 55,
    borderWidth: 9,
    borderColor: colors.tint2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  failRing: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  failDot: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amount: {
    alignSelf: 'stretch',
    marginTop: 28,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    paddingHorizontal: 18,
    paddingVertical: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  hero: { alignItems: 'center', paddingBottom: 64, paddingHorizontal: 24 },
  checkRing: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: 'rgba(255,255,255,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkDot: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.pure,
    alignItems: 'center',
    justifyContent: 'center',
  },
  block: { marginHorizontal: 12, marginTop: 12 },
  paidTag: {
    backgroundColor: colors.tint2,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  rule: { height: 1, backgroundColor: colors.line, marginVertical: 16 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  placedFoot: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: colors.pure,
  },
});
