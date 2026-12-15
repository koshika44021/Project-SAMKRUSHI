import {
  CANCELLATION_REASON_LABELS,
  ORDER_STATUS_LABELS,
  type OrderStatusData,
  REFUND_STATUS_LABELS,
  TIMELINE_LABELS,
} from '@samkrushi/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import {
  CircleHelp,
  Headphones,
  Hourglass,
  Info,
  KeyRound,
  Package,
  ShieldAlert,
  X,
} from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StateView } from '@/components/blocks';
import { CancelOrderSheet } from '@/components/cancel-order-sheet';
import { DeliveryCodeCard } from '@/components/delivery-code-card';
import { RowNutrition } from '@/components/nutrition';
import { Thumb } from '@/components/packs';
import { AppBar, Button, Card, Icon, IconBox, RoundButton, T } from '@/components/ui';
import {
  openHostedCheckout,
  resumePayment,
  useInvalidateOrders,
  useOrderStatus,
} from '@/features/data/checkout';
import { useAppConfig, useCatalogProducts } from '@/features/data/queries';
import { useDelivery } from '@/features/data/use-delivery';
import { ApiClientError } from '@/lib/api';
import { dateTimeIst, dayLabel, rupees, slotLong, slotShort, timeIst } from '@/lib/format';
import { productImageUrl } from '@/lib/images';
import { colors, gradients } from '@/theme/tokens';

type OrderItem = OrderStatusData['items'][number];

const itemsText = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;

/**
 * Order status (ANDROID §4.17–§4.18; design m2-app 12). Everything comes from
 * get-order-status: the server-derived timeline (incl. cancelled and refund
 * states), the packs and their lines, totals, the delivery code (Phase 7),
 * cancellation eligibility and the latest cancellation request (Phase 8).
 * Cancelling cancels the whole order (ADR-0021 §5).
 */
export default function OrderScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useOrderStatus(id ?? null, true);
  const config = useAppConfig();
  const delivery = useDelivery();
  const invalidate = useInvalidateOrders();
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const order = query.data;
  const today = config.data?.serverBusinessDate ?? null;
  // Nutrient lines: the values per 100 g and the sizes' weights from the catalog.
  const products = useCatalogProducts(
    order?.items.map((i) => i.productId) ?? [],
    delivery.date ?? order?.delivery.date ?? null,
    delivery.context?.zoneId,
  ).data;

  if (!order) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <AppBar compact title="Order" onBack={() => router.back()} line />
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
  const dayText =
    day.toLowerCase() === 'today' || day.toLowerCase() === 'tomorrow' ? day.toLowerCase() : day;
  const ended = order.status === 'cancelled' || order.status === 'returned';
  const packCount = order.packs.length;
  const packsLine =
    packCount > 1 ? `${packCount} packs in one delivery` : (order.packs[0]?.name ?? null);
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
              title: `Arriving ${dayText}, ${slotShort(order.delivery.startsAt, order.delivery.endsAt)}`,
              body:
                order.status === 'out_for_delivery' && order.fulfilment.riderName
                  ? `${order.fulfilment.riderName} is on the way with your order`
                  : (packsLine ?? slotLong(order.delivery.startsAt, order.delivery.endsAt)),
            };
  const codeSoon =
    !order.fulfilment.codeAvailable && ['confirmed', 'processing', 'packed'].includes(order.status);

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

  // One section per pack, in label order; orders from before packs have one list.
  const sections: { key: string; title: string | null; meta: string | null; items: OrderItem[] }[] =
    packCount > 0
      ? order.packs.map((pack) => ({
          key: pack.packType,
          title: pack.name,
          meta: `${itemsText(pack.itemCount)} · ${rupees(pack.subtotalPaise)}`,
          items: order.items.filter((item) => item.packType === pack.packType),
        }))
      : [{ key: 'items', title: null, meta: null, items: order.items }];

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <AppBar
        compact
        title={`Order #${order.orderNumber}`}
        subtitle={`Placed on ${dateTimeIst(order.placedAt)}`}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/orders'))}
        line
        right={
          <RoundButton
            icon={CircleHelp}
            label="Help"
            onPress={() => router.push('/help')}
            size={34}
          />
        }
      />
      <ScrollView
        style={{ backgroundColor: colors.surface }}
        contentContainerStyle={{ padding: 10, paddingBottom: 24, gap: 8 }}
      >
        <LinearGradient
          colors={ended ? ['#000000', '#222222'] : gradients.splash}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <T size={11.5} color={colors.pure} style={{ opacity: 0.9 }}>
            {hero.eyebrow}
          </T>
          <T
            size={19}
            weight="bold"
            color={colors.pure}
            accessibilityRole="header"
            testID="order-hero"
          >
            {hero.title}
          </T>
          {hero.body ? (
            <T size={12} color={colors.pure} style={{ opacity: 0.92 }}>
              {hero.body}
            </T>
          ) : null}
          {order.status === 'pending_payment' && order.payment.canResume ? (
            <Button
              compact
              label="Pay now"
              variant="dark"
              loading={paying}
              onPress={() => void pay()}
              style={{ marginTop: 10 }}
              testID="order-pay"
            />
          ) : null}
          {order.fulfilment.codeAvailable ? (
            <DeliveryCodeCard orderId={order.id} riderName={order.fulfilment.riderName} />
          ) : codeSoon ? (
            <View style={styles.codeSoon} testID="delivery-code-soon">
              <IconBox icon={KeyRound} size={32} />
              <View style={{ flex: 1 }}>
                <T size={11.5} weight="bold">
                  Delivery code
                </T>
                <T size={11.5} color={colors.ink2} style={{ lineHeight: 16 }}>
                  Shows here when the rider is on the way.
                </T>
              </View>
            </View>
          ) : null}
        </LinearGradient>

        {order.payment.underReview ? (
          <Card style={styles.notice}>
            <Icon as={ShieldAlert} size={18} color={colors.deep} />
            <T size={12.5} style={{ flex: 1 }}>
              We&apos;re checking this payment. You won&apos;t be charged twice.
            </T>
          </Card>
        ) : null}

        <Card style={{ paddingHorizontal: 14, paddingVertical: 12 }}>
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
                      <T size={11} weight="bold" color={colors.pure}>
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
                <View style={{ flex: 1, paddingBottom: last ? 0 : 10 }}>
                  <T
                    size={13.5}
                    weight={current ? 'bold' : 'medium'}
                    color={step.state === 'upcoming' ? colors.ink3 : colors.ink}
                  >
                    {step.key === 'payment' && order.paymentMethod === 'cod'
                      ? 'Cash on delivery confirmed'
                      : TIMELINE_LABELS[step.key]}
                  </T>
                  {step.at ? (
                    <T size={11} color={colors.ink2}>
                      {dateTimeIst(step.at)}
                    </T>
                  ) : null}
                </View>
              </View>
            );
          })}
        </Card>

        {sections.map((section) => (
          <Card key={section.key} style={styles.section} testID={`order-pack-${section.key}`}>
            {section.title ? (
              <View style={styles.sectionHead}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon as={Package} size={15} color={colors.deep} strokeWidth={2.2} />
                  <T size={14} weight="bold">
                    {section.title}
                  </T>
                </View>
                <T size={11.5} color={colors.ink2}>
                  {section.meta}
                </T>
              </View>
            ) : null}
            {section.items.map((item, i) => {
              const product = products?.get(item.productId);
              const sku = product?.skus.find((s) => s.skuId === item.skuId);
              return (
                <View
                  key={`${section.key}-${item.skuId}`}
                  style={[styles.item, i > 0 ? styles.itemRule : null]}
                >
                  <Thumb url={productImageUrl(item.imageKey)} size={40} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T size={13} weight="medium" numberOfLines={1}>
                      {item.productName}
                    </T>
                    <T size={11} color={colors.ink2}>
                      {`${item.skuLabel} × ${item.quantity}`}
                    </T>
                    {product && sku ? (
                      <RowNutrition product={product} sku={sku} quantity={item.quantity} />
                    ) : null}
                  </View>
                  <T size={13} weight="bold">
                    {rupees(item.lineTotalPaise)}
                  </T>
                </View>
              );
            })}
          </Card>
        ))}

        <Card style={{ paddingHorizontal: 14, paddingVertical: 10, gap: 2 }}>
          {packCount > 0 ? (
            order.packs.map((pack) => (
              <Row key={pack.packType} label={pack.name} value={rupees(pack.subtotalPaise)} />
            ))
          ) : (
            <Row label="Items total" value={rupees(order.subtotalPaise)} />
          )}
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
            <T size={11} color={colors.ink2}>
              Prices include applicable taxes.
            </T>
          ) : null}
        </Card>

        {order.refunds.length ? (
          <Card style={{ paddingHorizontal: 14, paddingVertical: 10, gap: 4 }}>
            <T size={14} weight="bold">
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
            <Icon as={Hourglass} size={18} color={colors.deep} />
            <View style={{ flex: 1 }}>
              <T size={13.5} weight="semibold">
                Cancellation requested
              </T>
              <T size={12} color={colors.ink2}>
                {CANCELLATION_REASON_LABELS[order.cancellationRequest.reasonCode]} · Our team will
                confirm shortly.
              </T>
            </View>
          </Card>
        ) : order.cancellationRequest?.status === 'rejected' && !ended ? (
          <Card style={styles.notice} testID="cancellation-rejected">
            <Icon as={Info} size={18} color={colors.deep} />
            <View style={{ flex: 1 }}>
              <T size={13.5} weight="semibold">
                We couldn&apos;t cancel this order
              </T>
              {order.cancellationRequest.decisionNote ? (
                <T size={12} color={colors.ink2}>
                  {order.cancellationRequest.decisionNote}
                </T>
              ) : null}
            </View>
          </Card>
        ) : null}

        <View style={styles.actions}>
          <Button
            compact
            variant="outline"
            label="Get help"
            icon={<Icon as={Headphones} size={17} />}
            onPress={() =>
              router.push({
                pathname: '/support/new',
                params: { orderId: order.id, orderNumber: order.orderNumber },
              })
            }
            style={{ flex: 1 }}
            testID="order-get-help"
          />
          {order.cancellationEligibility.allowed ? (
            <Button
              compact
              variant="outline"
              label="Cancel order"
              icon={<Icon as={X} size={17} />}
              onPress={() => setCancelling(true)}
              style={{ flex: 1 }}
              testID="order-cancel"
            />
          ) : null}
        </View>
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
    <View style={styles.row}>
      <T size={strong ? 14 : 13.5} weight={strong ? 'bold' : 'regular'}>
        {label}
      </T>
      <T size={strong ? 14 : 13.5} weight={strong ? 'bold' : 'regular'}>
        {value}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  hero: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, gap: 1 },
  codeSoon: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.pure,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  step: { flexDirection: 'row', gap: 12 },
  dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: colors.orange },
  dotCurrent: { borderWidth: 2, borderColor: colors.orange, backgroundColor: colors.tint2 },
  dotTodo: { borderWidth: 2, borderColor: colors.lineStrong },
  dotInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.orange },
  stem: { width: 2, flex: 1, minHeight: 14, backgroundColor: colors.lineStrong },
  section: { paddingHorizontal: 14, paddingTop: 2, paddingBottom: 4, borderRadius: 16 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    paddingBottom: 2,
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  itemRule: { borderTopWidth: 1, borderTopColor: colors.line },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  dashed: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(0,0,0,0.2)',
    marginTop: 4,
    marginBottom: 2,
  },
  notice: { padding: 12, flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 2 },
});
