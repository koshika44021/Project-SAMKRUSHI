import {
  CART_ISSUE_MESSAGES,
  type CartIssue,
  cartIsCheckoutReady,
  estimateSubtotalPaise,
  QUOTE_ISSUE_MESSAGES,
  quoteLineIssueMessage,
  type RevalidatedLine,
} from '@samkrushi/shared';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import {
  AlertCircle,
  ChevronRight,
  Clock,
  FileText,
  Home,
  ShieldCheck,
  MapPin,
  RefreshCw,
  Sun,
  Truck,
} from 'lucide-react-native';
import { useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InfoStrip, SectionHeader, StateView } from '@/components/blocks';
import { ProductCard } from '@/components/product-card';
import { SlotSheet } from '@/components/slot-sheet';
import { AppBar, Button, Card, Icon, IconBox, T } from '@/components/ui';
import { useCartRevalidation, useCatalog } from '@/features/data/queries';
import { useCheckout } from '@/features/data/use-checkout';
import { clockShort, dayLabel, rupees } from '@/lib/format';
import { isPhoto, resolveImageUrl } from '@/lib/images';
import { useCartStore } from '@/store/cart-store';
import { colors, radius } from '@/theme/tokens';

const basket = require('../../assets/images/photos/hero-basket.jpg') as number;

function issueText(issue: CartIssue, today: string | null, date: string | null): string {
  const when = date ? dayLabel(date, today).toLowerCase() : 'this date';
  switch (issue.type) {
    case 'price_changed':
      return `Price changed from ${rupees(issue.previousPricePaise)} to ${rupees(issue.currentPricePaise)}`;
    case 'quantity_above_max':
      return `Only ${issue.maxOrderable} left for ${when}. Reduce quantity.`;
    case 'unavailable':
      return `Out of stock for ${when}. Remove to continue.`;
    case 'sku_inactive':
      return CART_ISSUE_MESSAGES.sku_inactive;
    case 'quantity_invalid_step':
      return CART_ISSUE_MESSAGES.quantity_invalid_step;
  }
}

function Stepper({ line }: { line: RevalidatedLine }) {
  const setQuantity = useCartStore((s) => s.setQuantity);
  const step = line.current?.orderStepPacks ?? 1;
  const min = line.current?.minOrderPacks ?? 1;
  const max = line.current?.maxOrderable ?? line.line.quantity;
  const q = line.line.quantity;
  return (
    <View style={styles.step}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Decrease ${line.line.snapshot.productName}`}
        hitSlop={8}
        onPress={() => setQuantity(line.line.skuId, q - step < min ? 0 : q - step)}
      >
        <T size={18} weight="bold" color={colors.pure}>
          −
        </T>
      </Pressable>
      <T size={15} weight="bold" color={colors.pure}>
        {q}
      </T>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Increase ${line.line.snapshot.productName}`}
        accessibilityState={{ disabled: q + step > max }}
        disabled={q + step > max}
        hitSlop={8}
        style={{ opacity: q + step > max ? 0.45 : 1 }}
        onPress={() => setQuantity(line.line.skuId, q + step)}
      >
        <T size={18} weight="bold" color={colors.pure}>
          +
        </T>
      </Pressable>
    </View>
  );
}

/**
 * Cart and order review (ANDROID §4.7, §4.13; designs 12, 17, 26). The cart is
 * local and never a reservation. Lines are revalidated against the catalog
 * and, for a signed-in customer with an address and slot, against the SERVER
 * QUOTE (get-checkout-quote): its prices, delivery fee, tax mode, total and
 * issues are what the customer sees and pays. Nothing is changed silently.
 */
export default function CartScreen() {
  const insets = useSafeAreaInsets();
  const { delivery, session, lines, address, quote } = useCheckout();
  const remove = useCartStore((s) => s.setQuantity);
  const acceptPrice = useCartStore((s) => s.acceptPrice);
  const revalidation = useCartRevalidation(delivery.date, delivery.context?.zoneId);
  const [slotOpen, setSlotOpen] = useState(false);
  const suggestions = useCatalog(
    delivery.date
      ? { businessDate: delivery.date, zoneId: delivery.context?.zoneId, pageSize: 20 }
      : null,
  );

  if (lines.length === 0) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <AppBar title="My cart" onBack={() => router.back()} />
        <StateView
          image={basket}
          title="Your cart is empty"
          body="Fresh vegetables and fruits, harvested for you every morning."
          action={{ label: 'Start shopping', onPress: () => router.navigate('/(tabs)') }}
        />
      </View>
    );
  }

  const checked = revalidation.data ?? lines.map((line) => ({ line, current: null, issues: [] }));
  const changed = revalidation.data ? checked.filter((r) => r.issues.length > 0).length : 0;
  const ready = revalidation.data ? cartIsCheckoutReady(checked) : false;
  const estimate = estimateSubtotalPaise(checked);
  const packs = lines.reduce((sum, l) => sum + l.quantity, 0);
  // The server quote, once it matches the cart, is authoritative.
  const q = quote.data && quote.data.lines.length === lines.length ? quote.data : null;
  const quoteLine = new Map((q?.lines ?? []).map((l) => [l.skuId, l]));
  const quoteBlocked = q ? !q.canPlaceOrder : false;
  const globalIssues = (q?.issues ?? []).map((i) =>
    i.type === 'address_not_serviceable' && i.message ? i.message : QUOTE_ISSUE_MESSAGES[i.type],
  );
  const policy = q?.policies.find((p) => p.type === 'cancellation') ?? q?.policies[0] ?? null;
  const inCart = new Set(lines.map((l) => l.productId));
  const extras = (suggestions.data?.products ?? [])
    .filter((p) => !inCart.has(p.productId))
    .slice(0, 8);
  const deliveryText =
    delivery.dayText && delivery.slot
      ? `${delivery.dayText}, ${clockShort(delivery.slot.startsAt)}`
      : delivery.dayText;

  const proceed = () => {
    if (!session) {
      router.push({ pathname: '/login', params: { returnTo: '/cart' } });
      return;
    }
    if (!address) {
      router.push('/addresses/edit');
      return;
    }
    if (!delivery.slot) {
      setSlotOpen(true);
      return;
    }
    if (!q) {
      void quote.refetch();
      return;
    }
    if (q.canPlaceOrder) router.push('/checkout/payment');
    else Alert.alert('Review your order', globalIssues[0] ?? 'Some items need your attention.');
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <AppBar
        title="My cart"
        onBack={() => router.back()}
        subtitle={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Icon as={MapPin} size={12} color={colors.ink2} />
            <T size={12} color={colors.ink2} numberOfLines={1}>
              {address
                ? `${address.label[0]?.toUpperCase()}${address.label.slice(1)} – ${address.line1}`
                : `${delivery.context?.zoneName ?? ''} · ${delivery.context?.pin ?? ''}`}
            </T>
          </View>
        }
      />
      <ScrollView
        style={{ backgroundColor: colors.surface }}
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        {changed > 0 ? (
          <InfoStrip
            dark
            icon={RefreshCw}
            text={`${changed} ${changed === 1 ? 'item' : 'items'} changed since you added ${changed === 1 ? 'it' : 'them'}. Review to continue.`}
          />
        ) : delivery.headline ? (
          <InfoStrip icon={Sun} text={`Delivery ${delivery.headline}`} />
        ) : null}

        <Card style={styles.block}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setSlotOpen(true)}
            style={styles.slotRow}
            testID="cart-slot"
          >
            <IconBox icon={Clock} size={44} />
            <View style={{ flex: 1 }}>
              <T size={12} color={colors.ink2}>
                Delivery slot
              </T>
              <T size={16} weight="bold">
                {delivery.headline ?? 'Choose a slot'}
              </T>
            </View>
            <T size={14} weight="semibold" color={colors.deep}>
              Change
            </T>
          </Pressable>
        </Card>

        <Card style={styles.block}>
          <View style={styles.itemsHead}>
            <T size={16} weight="bold">
              {packs} {packs === 1 ? 'item' : 'items'}
            </T>
            <T size={12} color={colors.ink2}>
              Prices confirmed at checkout
            </T>
          </View>
          {checked.map((r) => {
            const url = resolveImageUrl(r.line.snapshot.imageUrl);
            const server = quoteLine.get(r.line.skuId);
            const price =
              server?.unitPricePaise ?? r.current?.pricePaise ?? r.line.snapshot.pricePaise;
            const serverIssues = server?.issues ?? [];
            const blocking =
              r.issues.some((i) => i.type === 'unavailable' || i.type === 'sku_inactive') ||
              serverIssues.some((i) => i.type === 'unavailable' || i.type === 'sku_inactive');
            return (
              <View key={r.line.skuId} style={styles.line} testID={`cart-line-${r.line.skuId}`}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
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
                    <T size={14} weight="medium" numberOfLines={2}>
                      {r.line.snapshot.productName}
                    </T>
                    <T size={12} color={colors.ink2}>
                      {r.line.snapshot.skuLabel}
                    </T>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 6 }}>
                    {blocking ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => remove(r.line.skuId, 0)}
                        style={styles.removeBtn}
                      >
                        <T size={13} weight="semibold" color={colors.deep}>
                          Remove
                        </T>
                      </Pressable>
                    ) : (
                      <Stepper line={r} />
                    )}
                    <T size={14} weight="bold">
                      {rupees(price * r.line.quantity)}
                    </T>
                  </View>
                </View>
                {r.issues.map((issue) => (
                  <View key={issue.type} style={styles.issue} accessibilityLiveRegion="polite">
                    <Icon as={AlertCircle} size={18} color={colors.deep} />
                    <T size={13} weight="semibold" color={colors.deep} style={{ flex: 1 }}>
                      {issueText(issue, delivery.today, delivery.date)}
                    </T>
                    {issue.type === 'price_changed' && r.current ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Accept the new price"
                        hitSlop={8}
                        onPress={() => r.current && acceptPrice(r.current)}
                      >
                        <T
                          size={13}
                          weight="bold"
                          color={colors.deep}
                          style={{ textDecorationLine: 'underline' }}
                        >
                          OK
                        </T>
                      </Pressable>
                    ) : null}
                  </View>
                ))}
                {r.issues.length === 0
                  ? serverIssues.map((issue) => (
                      <View key={issue.type} style={styles.issue} accessibilityLiveRegion="polite">
                        <Icon as={AlertCircle} size={18} color={colors.deep} />
                        <T size={13} weight="semibold" color={colors.deep} style={{ flex: 1 }}>
                          {quoteLineIssueMessage(issue)}
                        </T>
                      </View>
                    ))
                  : null}
              </View>
            );
          })}
        </Card>

        {extras.length ? (
          <View style={{ paddingHorizontal: 16, paddingTop: 22 }}>
            <SectionHeader title="Don't forget" />
            <FlatList
              data={extras}
              keyExtractor={(p) => p.productId}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 10, paddingRight: 16 }}
              style={{ marginRight: -16 }}
              renderItem={({ item }) => (
                <ProductCard product={item} width={138} deliveryText={deliveryText} />
              )}
            />
          </View>
        ) : null}

        <Card style={[styles.block, { padding: 16 }]}>
          <T size={17} weight="bold" style={{ marginBottom: 12 }}>
            Bill details
          </T>
          <View style={styles.billRow}>
            <Icon as={FileText} size={18} color={colors.ink2} />
            <T size={14} style={{ flex: 1 }}>
              Items total
            </T>
            <T size={14}>{rupees(q?.subtotalPaise ?? estimate)}</T>
          </View>
          <View style={styles.billRow}>
            <Icon as={Truck} size={18} color={colors.ink2} />
            <T size={14} style={{ flex: 1 }}>
              Delivery fee
            </T>
            {q ? (
              <T size={14} testID="cart-delivery-fee">
                {q.deliveryFeePaise === 0 ? 'Free' : rupees(q.deliveryFeePaise)}
              </T>
            ) : (
              <T size={13} color={colors.ink2}>
                Shown at checkout
              </T>
            )}
          </View>
          <View style={styles.dashed} />
          <View style={styles.billRow}>
            <T size={16} weight="bold" style={{ flex: 1 }}>
              {q ? 'To pay' : 'Estimated total'}
            </T>
            <T size={16} weight="bold" testID="cart-estimate">
              {rupees(q?.totalPaise ?? estimate)}
            </T>
          </View>
          <T size={12} color={colors.ink2} style={{ marginTop: 6 }}>
            {q
              ? q.tax.mode === 'inclusive'
                ? 'Prices include applicable taxes.'
                : 'Taxes, if any, are added at checkout.'
              : 'Final prices, fees and taxes are confirmed at checkout.'}
          </T>
        </Card>

        {policy ? (
          <Card style={[styles.block, { padding: 16 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Icon as={ShieldCheck} size={18} color={colors.deep} />
              <T size={16} weight="bold">
                Cancellation & refunds
              </T>
            </View>
            <T size={13} color={colors.ink2}>
              {`${policy.title} (version ${policy.version}) applies to this order.`}
            </T>
            <Pressable
              accessibilityRole="link"
              onPress={() =>
                router.push({ pathname: '/policy/[type]', params: { type: policy.type } })
              }
              hitSlop={8}
              style={{ marginTop: 6 }}
            >
              <T size={13} weight="semibold" color={colors.deep}>
                Read the policy
              </T>
            </Pressable>
          </Card>
        ) : null}

        {globalIssues.length ? (
          <View style={{ marginHorizontal: 12, marginTop: 12, gap: 8 }}>
            {globalIssues.map((text) => (
              <View key={text} style={styles.issue} accessibilityLiveRegion="polite">
                <Icon as={AlertCircle} size={18} color={colors.deep} />
                <T size={13} weight="semibold" color={colors.deep} style={{ flex: 1 }}>
                  {text}
                </T>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.foot, { paddingBottom: insets.bottom + 10 }]}>
        {session ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(address ? '/addresses' : '/addresses/edit')}
            style={styles.addrStrip}
          >
            <Icon as={Home} size={20} color={colors.deep} />
            <View style={{ flex: 1 }}>
              <T size={13} weight="semibold">
                {address
                  ? `Delivering to ${address.label[0]?.toUpperCase()}${address.label.slice(1)}`
                  : 'Add a delivery address'}
              </T>
              {address ? (
                <T size={12} color={colors.ink2} numberOfLines={1}>
                  {address.line1}, {address.locality}
                </T>
              ) : null}
            </View>
            <T size={14} weight="semibold" color={colors.deep}>
              {address ? 'Change' : 'Add'}
            </T>
          </Pressable>
        ) : null}
        {changed > 0 || (revalidation.data && !ready) || quoteBlocked ? (
          <Button label="Review items to continue" disabled />
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={proceed}
            disabled={revalidation.isLoading || quote.isFetching}
            style={[
              styles.payBtn,
              revalidation.isLoading || quote.isFetching ? { opacity: 0.6 } : null,
            ]}
            testID="cart-proceed"
          >
            <View>
              <T size={17} weight="bold" color={colors.pure}>
                {rupees(q?.totalPaise ?? estimate)}
              </T>
              <T size={10} weight="medium" color="rgba(255,255,255,0.9)">
                {q ? 'TOTAL' : 'ESTIMATE'}
              </T>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <T size={16} weight="semibold" color={colors.pure}>
                {session ? 'Proceed to pay' : 'Log in to continue'}
              </T>
              <Icon as={ChevronRight} size={20} color={colors.pure} />
            </View>
          </Pressable>
        )}
      </View>
      <SlotSheet visible={slotOpen} onClose={() => setSlotOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  fill: { width: '100%', height: '100%' },
  cut: { width: '84%', height: '84%' },
  block: { marginHorizontal: 12, marginTop: 12 },
  slotRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  itemsHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 4,
  },
  line: { paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  thumb: {
    width: 62,
    height: 62,
    borderRadius: radius.lg,
    backgroundColor: colors.tint,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  step: {
    height: 32,
    width: 88,
    borderRadius: radius.md,
    backgroundColor: colors.orange,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
  },
  removeBtn: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.pure,
  },
  issue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.tint,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  billRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  dashed: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.lineStrong,
    marginVertical: 8,
  },
  foot: {
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: colors.pure,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    gap: 10,
  },
  addrStrip: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  payBtn: {
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: colors.orange,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
});
