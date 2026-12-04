import {
  CANCELLATION_REASON_LABELS,
  ORDER_STATUS_LABELS,
  REFUND_STATUS_LABELS,
  TIMELINE_LABELS,
} from '@samkrushi/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ChevronRight,
  CircleHelp,
  HelpCircle,
  Hourglass,
  Info,
  ShieldAlert,
} from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StateView } from '@/components/blocks';
import { CancelOrderSheet } from '@/components/cancel-order-sheet';
import { DeliveryCodeCard } from '@/components/delivery-code-card';
import { AppBar, Button, Card, Icon, RoundButton, T } from '@/components/ui';
import {
  openHostedCheckout,
  resumePayment,
  useInvalidateOrders,
  useOrderStatus,
} from '@/features/data/checkout';
import { useAppConfig } from '@/features/data/queries';
import { ApiClientError } from '@/lib/api';
import { dateTimeIst, dayLabel, rupees, slotLong, timeIst } from '@/lib/format';
import { isPhoto, productImageUrl } from '@/lib/images';
import { colors, gradients, radius } from '@/theme/tokens';

/**
 * Order status (ANDROID §4.17–§4.18, designs 19 and 29). Everything comes
 * from get-order-status: the server-derived timeline (incl. cancelled and
 * refund states), totals, the delivery code (Phase 7), cancellation
 * eligibility and the latest cancellation request (Phase 8).
 */
export default function OrderScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useOrderStatus(id ?? null, true);
  const config = useAppConfig();
  const invalidate = useInvalidateOrders();
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const order = query.data;
  const today = config.data?.serverBusinessDate ?? null;

  if (!order) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <AppBar title="Order" onBack={() => router.back()} line />
        {query.isError ? (
          <StateView
            icon={ShieldAlert}
            title="We couldn't load this order"
            body="Check your connection and try again."
            action={{ label: 'Try again', onPress: () => void query.refetch() }}
          />
        ) : (
          <ActivityIndicator color={colors.orange} style={{ marginTop: 40 }} />
        )}
      </View>
    );
  }

  const day = dayLabel(order.delivery.date, today);
  const ended = order.status === 'cancelled' || order.status === 'returned';
  const hero =
    order.status === 'pending_payment'
      ? {
          eyebrow: 'Awaiting payment',
          title: 'Complete your payment',
          body: order.payment.reservationExpiresAt
            ? `Your order is held until ${timeIst(order.payment.reservationExpiresAt)}.`
            : '',
        }
      : ended
        ? {
            eyebrow: ORDER_STATUS_LABELS[order.status],
            title: 'Order cancelled',
            body: order.cancellationReason ?? '',
          }
        : order.status === 'delivered'
          ? { eyebrow: 'Delivered', title: 'Delivered', body: 'Enjoy your fresh harvest!' }
          : {
              eyebrow: ORDER_STATUS_LABELS[order.status],
              title: `Arriving ${day.toLowerCase() === 'today' || day.toLowerCase() === 'tomorrow' ? day.toLowerCase() : day}`,
              body:
                order.status === 'out_for_delivery' && order.fulfilment.riderName
                  ? `${order.fulfilment.riderName} is on the way with your order`
                  : slotLong(order.delivery.startsAt, order.delivery.endsAt),
            };

  const pay = async () => {
    setPaying(true);
    try {
      await openHostedCheckout(await resumePayment(order.id));
      router.push({ pathname: '/checkout/status', params: { orderId: order.id } });
    } catch (error) {
      Alert.alert(
        'Payment could not open',
        error instanceof ApiClientError ? error.message : 'Please try again.',
      );
    } finally {
      setPaying(false);
    }
  };

  const totalLabel =
    order.paymentMethod === 'cod'
      ? order.paymentStatus === 'cash_collected'
        ? 'Paid in cash'
        : 'To pay on delivery'
      : ['captured', 'partially_refunded', 'refunded'].includes(order.paymentStatus)
        ? 'Paid online'
        : 'Total';

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <AppBar
        title={`Order #${order.orderNumber}`}
        subtitle={`Placed on ${dateTimeIst(order.placedAt)}`}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/orders'))}
        line
        right={<RoundButton icon={CircleHelp} label="Help" onPress={() => router.push('/help')} />}
      />
      <ScrollView
        style={{ backgroundColor: colors.surface }}
        contentContainerStyle={{ padding: 12, paddingBottom: 32, gap: 12 }}
      >
        <LinearGradient
          colors={ended ? ['#000000', '#222222'] : gradients.header}
          style={styles.hero}
        >
          <T size={14} color={colors.pure} style={{ opacity: 0.92 }}>
            {hero.eyebrow}
          </T>
          <T
            size={26}
            weight="bold"
            color={colors.pure}
            accessibilityRole="header"
            testID="order-hero"
          >
            {hero.title}
          </T>
          {hero.body ? (
            <T size={14} color={colors.pure} style={{ opacity: 0.92 }}>
              {hero.body}
            </T>
          ) : null}
          {order.status === 'pending_payment' && order.payment.canResume ? (
            <Button
              label="Pay now"
              variant="dark"
              loading={paying}
              onPress={() => void pay()}
              style={{ marginTop: 14 }}
              testID="order-pay"
            />
          ) : null}
          {order.fulfilment.codeAvailable ? (
            <DeliveryCodeCard orderId={order.id} riderName={order.fulfilment.riderName} />
          ) : null}
        </LinearGradient>

        {order.payment.underReview ? (
          <Card style={{ padding: 14, flexDirection: 'row', gap: 10 }}>
            <Icon as={ShieldAlert} size={20} color={colors.deep} />
            <T size={13} style={{ flex: 1 }}>
              We&apos;re checking this payment. You won&apos;t be charged twice.
            </T>
          </Card>
        ) : null}

        <Card style={{ padding: 18 }}>
          {order.timeline.map((step, index) => {
            const last = index === order.timeline.length - 1;
            const done = step.state === 'done';
            const current = step.state === 'current';
            return (
              <View key={step.key} style={styles.step} testID={`timeline-${step.key}`}>
                <View style={{ alignItems: 'center' }}>
                  <View
                    style={[
                      styles.dot,
                      done ? styles.dotDone : current ? styles.dotCurrent : styles.dotTodo,
                    ]}
                  >
                    {done ? (
                      <T size={13} weight="bold" color={colors.pure}>
                        ✓
                      </T>
                    ) : current ? (
                      <View style={styles.dotInner} />
                    ) : null}
                  </View>
                  {!last ? (
                    <View style={[styles.stem, done ? { backgroundColor: colors.orange } : null]} />
                  ) : null}
                </View>
                <View style={{ flex: 1, paddingBottom: last ? 0 : 16 }}>
                  <T
                    size={16}
                    weight={current ? 'bold' : 'medium'}
                    color={step.state === 'upcoming' ? colors.ink3 : colors.ink}
                  >
                    {step.key === 'payment' && order.paymentMethod === 'cod'
                      ? 'Cash on delivery confirmed'
                      : TIMELINE_LABELS[step.key]}
                  </T>
                  {step.at ? (
                    <T size={13} color={colors.ink2}>
                      {dateTimeIst(step.at)}
                    </T>
                  ) : null}
                </View>
              </View>
            );
          })}
        </Card>

        <Card style={{ paddingVertical: 6 }}>
          {order.items.map((item) => {
            const url = productImageUrl(item.imageKey);
            return (
              <View key={item.skuId} style={styles.item}>
                <View style={styles.thumb}>
                  {url ? (
                    <Image
                      source={{ uri: url }}
                      style={isPhoto(url) ? styles.fill : styles.cut}
                      contentFit={isPhoto(url) ? 'cover' : 'contain'}
                    />
                  ) : null}
                </View>
                <View style={{ flex: 1 }}>
                  <T size={15} weight="medium" numberOfLines={2}>
                    {item.productName}
                  </T>
                  <T size={13} color={colors.ink2}>
                    {item.skuLabel}
                  </T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T size={13} color={colors.ink2}>
                    Qty {item.quantity}
                  </T>
                  <T size={15} weight="bold">
                    {rupees(item.lineTotalPaise)}
                  </T>
                </View>
              </View>
            );
          })}
        </Card>

        <Card style={{ padding: 18, gap: 8 }}>
          <Row label="Items total" value={rupees(order.subtotalPaise)} />
          {order.discountPaise > 0 ? (
            <Row label="Discount" value={`− ${rupees(order.discountPaise)}`} />
          ) : null}
          <Row
            label="Delivery fee"
            value={order.deliveryFeePaise === 0 ? 'Free' : rupees(order.deliveryFeePaise)}
          />
          {order.fulfilment.adjustmentPaise > 0 ? (
            <Row
              label={
                order.paymentMethod === 'cod'
                  ? 'Items not available (not charged)'
                  : 'Items not available (refunded)'
              }
              value={`− ${rupees(order.fulfilment.adjustmentPaise)}`}
            />
          ) : null}
          <View style={styles.dashed} />
          <Row label={totalLabel} value={rupees(order.totalPaise)} strong />
          {order.tax.mode === 'inclusive' ? (
            <T size={12} color={colors.ink2}>
              Prices include applicable taxes.
            </T>
          ) : null}
        </Card>

        {order.refunds.length ? (
          <Card style={{ padding: 18, gap: 8 }}>
            <T size={16} weight="bold">
              Refund
            </T>
            {order.refunds.map((refund) => (
              <Row
                key={refund.id}
                label={REFUND_STATUS_LABELS[refund.status]}
                value={rupees(refund.amountPaise)}
              />
            ))}
          </Card>
        ) : null}

        {order.cancellationRequest?.status === 'requested' ? (
          <Card style={styles.notice} testID="cancellation-requested">
            <Icon as={Hourglass} size={20} color={colors.deep} />
            <View style={{ flex: 1 }}>
              <T size={15} weight="semibold">
                Cancellation requested
              </T>
              <T size={13} color={colors.ink2}>
                {CANCELLATION_REASON_LABELS[order.cancellationRequest.reasonCode]} · Our team will
                confirm shortly.
              </T>
            </View>
          </Card>
        ) : order.cancellationRequest?.status === 'rejected' && !ended ? (
          <Card style={styles.notice} testID="cancellation-rejected">
            <Icon as={Info} size={20} color={colors.deep} />
            <View style={{ flex: 1 }}>
              <T size={15} weight="semibold">
                We couldn&apos;t cancel this order
              </T>
              {order.cancellationRequest.decisionNote ? (
                <T size={13} color={colors.ink2}>
                  {order.cancellationRequest.decisionNote}
                </T>
              ) : null}
            </View>
          </Card>
        ) : null}

        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.push({
              pathname: '/support/new',
              params: { orderId: order.id, orderNumber: order.orderNumber },
            })
          }
          style={styles.helpRow}
          testID="order-get-help"
        >
          <Icon as={HelpCircle} size={20} color={colors.deep} />
          <T size={14} weight="medium" style={{ flex: 1 }}>
            Get help with this order
          </T>
          <Icon as={ChevronRight} size={18} color={colors.ink2} />
        </Pressable>

        {order.cancellationEligibility.allowed ? (
          <Button
            label="Cancel order"
            variant="outline"
            onPress={() => setCancelling(true)}
            testID="order-cancel"
          />
        ) : null}
      </ScrollView>
      <CancelOrderSheet
        visible={cancelling}
        onClose={() => setCancelling(false)}
        orderId={order.id}
        requiresApproval={order.cancellationEligibility.requiresApproval}
        onDone={() => invalidate(order.id)}
      />
    </View>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <T size={strong ? 16 : 15} weight={strong ? 'bold' : 'regular'}>
        {label}
      </T>
      <T size={strong ? 16 : 15} weight={strong ? 'bold' : 'regular'}>
        {value}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  hero: { borderRadius: radius.card, padding: 22, gap: 4 },
  step: { flexDirection: 'row', gap: 16 },
  dot: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: colors.orange },
  dotCurrent: { borderWidth: 2, borderColor: colors.orange, backgroundColor: colors.tint2 },
  dotTodo: { borderWidth: 2, borderColor: colors.lineStrong },
  dotInner: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.orange },
  stem: { width: 2, flex: 1, minHeight: 22, backgroundColor: colors.lineStrong },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: radius.lg,
    backgroundColor: colors.tint,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fill: { width: '100%', height: '100%' },
  cut: { width: '84%', height: '84%' },
  dashed: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.lineStrong,
    marginVertical: 4,
  },
  helpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    backgroundColor: colors.pure,
    borderRadius: radius.card,
  },
  notice: { padding: 14, flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
});
