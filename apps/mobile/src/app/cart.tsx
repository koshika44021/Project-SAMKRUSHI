import {
  CART_ISSUE_MESSAGES,
  type CartIssue,
  DAY_PACK_NAMES,
  type DayPackCode,
  QUOTE_ISSUE_MESSAGES,
  QUOTE_PACK_ISSUE_MESSAGES,
  type QuoteLine,
  quoteLineIssueMessage,
  type RevalidatedLine,
  type RevalidatedPack,
} from '@samkrushi/shared';
import { router } from 'expo-router';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Home,
  MapPin,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Truck,
} from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InfoStrip, StateView } from '@/components/blocks';
import { RowNutrition } from '@/components/nutrition';
import { Checkbox, FillPackSheet, PackMeterBox, Thumb } from '@/components/packs';
import { SlotSheet } from '@/components/slot-sheet';
import { AppBar, Button, Icon, IconBox, T } from '@/components/ui';
import { useFamily } from '@/features/data/family';
import { useAppConfig, useCartRevalidation } from '@/features/data/queries';
import { useCheckout } from '@/features/data/use-checkout';
import { dayLabel, rupees } from '@/lib/format';
import { resolveImageUrl } from '@/lib/images';
import { useCartStore } from '@/store/cart-store';
import { colors } from '@/theme/tokens';

const basket = require('../../assets/images/photos/hero-basket.jpg') as number;

function issueText(issue: CartIssue, today: string | null, date: string | null): string {
  const when = date ? dayLabel(date, today).toLowerCase() : 'this date';
  switch (issue.type) {
    case 'price_changed':
      return `Price changed from ${rupees(issue.previousPricePaise)} to ${rupees(issue.currentPricePaise)}`;
    case 'quantity_above_max':
      return `Only ${issue.maxOrderable} left for ${when} across your packs. Reduce quantity.`;
    case 'unavailable':
      return `Out of stock for ${when}. Remove to continue.`;
    case 'sku_inactive':
      return CART_ISSUE_MESSAGES.sku_inactive;
    case 'quantity_invalid_step':
      return CART_ISSUE_MESSAGES.quantity_invalid_step;
  }
}

/** The compact stepper of a pack line (mockups `.stp`). */
function Stepper({ line, packType }: { line: RevalidatedLine; packType: DayPackCode }) {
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
        onPress={() => setQuantity(line.line.skuId, q - step < min ? 0 : q - step, packType)}
      >
        <Icon as={Minus} size={14} color={colors.pure} strokeWidth={2.6} />
      </Pressable>
      <T size={13} weight="bold" color={colors.pure}>
        {q}
      </T>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Increase ${line.line.snapshot.productName}`}
        accessibilityState={{ disabled: q + step > max }}
        disabled={q + step > max}
        hitSlop={8}
        style={{ opacity: q + step > max ? 0.45 : 1 }}
        onPress={() => setQuantity(line.line.skuId, q + step, packType)}
      >
        <Icon as={Plus} size={14} color={colors.pure} strokeWidth={2.6} />
      </Pressable>
    </View>
  );
}

/** Display estimate of a pack: current prices where known, else the prices seen when adding. */
function packEstimate(pack: RevalidatedPack): number {
  return pack.lines.reduce(
    (sum, r) => sum + (r.current?.pricePaise ?? r.line.snapshot.pricePaise) * r.line.quantity,
    0,
  );
}

const itemsText = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;

/**
 * My packs (ADR-0021 §5; design m2-app 09): one card per pack with its "order
 * now" tick (decision 66), the family meter with "Fill my pack", its lines and
 * their nutrient line; one delivery, slot and fee for the ticked packs
 * (decision 78). The cart is local and never a reservation: lines are
 * revalidated against the catalog and, for a signed-in customer with an
 * address and slot, against the SERVER QUOTE, whose prices, fee, tax mode,
 * total and issues are what the customer pays.
 */
export default function CartScreen() {
  const insets = useSafeAreaInsets();
  const { delivery, session, cart, packs: ordered, address, quote } = useCheckout();
  const setQuantity = useCartStore((s) => s.setQuantity);
  const tick = useCartStore((s) => s.tick);
  const acceptPrice = useCartStore((s) => s.acceptPrice);
  const revalidation = useCartRevalidation(delivery.date, delivery.context?.zoneId);
  const types = useAppConfig().data?.packs.types;
  const family = useFamily(Boolean(session));
  const members = (session ? (family.data ?? []) : []).filter((m) => m.ageGroup !== null).length;
  const [slotOpen, setSlotOpen] = useState(false);
  const [fillFor, setFillFor] = useState<DayPackCode | null>(null);

  if (cart.packs.length === 0) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <AppBar compact title="My packs" onBack={() => router.back()} />
        <StateView
          image={basket}
          title="Your packs are empty"
          body="Fresh vegetables and fruits, harvested for you every morning."
          action={{ label: 'Start shopping', onPress: () => router.navigate('/(tabs)') }}
        />
      </View>
    );
  }

  const checked: RevalidatedPack[] =
    revalidation.data?.packs ??
    cart.packs.map((p) => ({
      packType: p.packType,
      ticked: p.ticked,
      lines: p.lines.map((line) => ({ line, current: null, issues: [] })),
      issues: [],
    }));
  const products = revalidation.data?.products;
  const tickedPacks = checked.filter((p) => p.ticked);
  const changed = revalidation.data
    ? tickedPacks.reduce((n, p) => n + p.lines.filter((r) => r.issues.length > 0).length, 0)
    : 0;
  const ready =
    Boolean(revalidation.data) &&
    tickedPacks.length > 0 &&
    tickedPacks.every((p) => p.issues.length === 0 && p.lines.every((r) => r.issues.length === 0));
  const estimate = tickedPacks.reduce((sum, p) => sum + packEstimate(p), 0);
  const lineCount = ordered.reduce((n, p) => n + p.lines.length, 0);
  // The server quote, once it matches the ticked packs, is authoritative.
  const q = quote.data && quote.data.lines.length === lineCount ? quote.data : null;
  const quoteLine = new Map<string, QuoteLine>(
    (q?.lines ?? []).map((l) => [`${l.packType}:${l.skuId}`, l]),
  );
  const quotePack = new Map((q?.packs ?? []).map((p) => [p.packType, p]));
  const quoteBlocked = q ? !q.canPlaceOrder : false;
  const globalIssues = (q?.issues ?? []).map((i) =>
    i.type === 'address_not_serviceable' && i.message ? i.message : QUOTE_ISSUE_MESSAGES[i.type],
  );
  const policy = q?.policies.find((p) => p.type === 'cancellation') ?? q?.policies[0] ?? null;
  const name = (packType: DayPackCode) =>
    types?.find((t) => t.code === packType)?.name ?? DAY_PACK_NAMES[packType];
  const addressLabel = address
    ? `${address.label[0]?.toUpperCase()}${address.label.slice(1)}`
    : null;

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
        compact
        title="My packs"
        onBack={() => router.back()}
        subtitle={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change the delivery address"
            disabled={!session}
            onPress={() => router.push(address ? '/addresses' : '/addresses/edit')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}
          >
            <Icon as={MapPin} size={12} color={colors.ink2} />
            <T size={11} color={colors.ink2} numberOfLines={1} style={{ flexShrink: 1 }}>
              {address
                ? `${addressLabel} – ${address.line1}`
                : `${delivery.context?.zoneName ?? ''} · ${delivery.context?.pin ?? ''}`}
            </T>
            {session ? <Icon as={ChevronDown} size={12} /> : null}
          </Pressable>
        }
      />
      {changed > 0 ? (
        <InfoStrip
          dark
          icon={RefreshCw}
          text={`${changed} ${changed === 1 ? 'item' : 'items'} changed since you added ${changed === 1 ? 'it' : 'them'}. Review to continue.`}
        />
      ) : (
        <InfoStrip icon={Check} text="Tick the packs you want to order now" />
      )}
      <ScrollView
        style={{ backgroundColor: colors.surface }}
        contentContainerStyle={{ paddingHorizontal: 10, paddingTop: 10, paddingBottom: 14 }}
      >
        {checked.map((pack) => {
          const server = quotePack.get(pack.packType);
          const total = pack.ticked && server ? server.subtotalPaise : packEstimate(pack);
          const items = pack.lines.length;
          const detail = pack.ticked
            ? `${itemsText(items)}${members > 0 ? ` · for ${members} ${members === 1 ? 'member' : 'members'}` : ''}`
            : `${itemsText(items)} · stays in your cart`;
          return (
            <View
              key={pack.packType}
              style={[styles.pack, pack.ticked ? styles.packOn : null]}
              testID={`pack-${pack.packType}`}
            >
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: pack.ticked }}
                accessibilityLabel={`Order the ${name(pack.packType)} now`}
                onPress={() => tick(pack.packType, !pack.ticked)}
                style={styles.packHead}
                testID={`pack-tick-${pack.packType}`}
              >
                <Checkbox on={pack.ticked} />
                <View style={{ flex: 1 }}>
                  <T size={14} weight="bold">
                    {name(pack.packType)}
                  </T>
                  <T size={11.5} color={colors.ink2}>
                    {detail}
                  </T>
                </View>
                <T size={14} weight="bold" testID={`pack-total-${pack.packType}`}>
                  {rupees(total)}
                </T>
              </Pressable>
              {pack.issues.map((issue) => (
                <View key={issue.type} style={[styles.issue, { marginHorizontal: 14 }]}>
                  <Icon as={AlertCircle} size={16} color={colors.deep} />
                  <T size={12} weight="semibold" color={colors.deep} style={{ flex: 1 }}>
                    {QUOTE_PACK_ISSUE_MESSAGES[issue.type]}
                  </T>
                </View>
              ))}
              {pack.ticked ? (
                <PackMeterBox packType={pack.packType} onFill={() => setFillFor(pack.packType)} />
              ) : null}
              <View style={[styles.lines, pack.ticked ? null : { opacity: 0.55 }]}>
                {pack.lines.map((r, i) => {
                  const serverLine = pack.ticked
                    ? quoteLine.get(`${pack.packType}:${r.line.skuId}`)
                    : undefined;
                  const price =
                    serverLine?.unitPricePaise ??
                    r.current?.pricePaise ??
                    r.line.snapshot.pricePaise;
                  const serverIssues = serverLine?.issues ?? [];
                  const blocking =
                    r.issues.some((x) => x.type === 'unavailable' || x.type === 'sku_inactive') ||
                    serverIssues.some((x) => x.type === 'unavailable' || x.type === 'sku_inactive');
                  const product = products?.get(r.line.productId);
                  return (
                    <View
                      key={r.line.skuId}
                      style={[styles.line, i > 0 ? styles.lineRule : null]}
                      testID={`cart-line-${r.line.skuId}`}
                    >
                      <View style={styles.lineRow}>
                        <Thumb
                          url={resolveImageUrl(r.line.snapshot.imageUrl)}
                          size={pack.ticked ? 46 : 40}
                        />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <T size={13} weight="medium" numberOfLines={1}>
                            {r.line.snapshot.productName}
                          </T>
                          <T size={11} color={colors.ink2} numberOfLines={1}>
                            {pack.ticked
                              ? r.line.snapshot.skuLabel
                              : `${r.line.snapshot.skuLabel} × ${r.line.quantity}`}
                          </T>
                          {product && r.current ? (
                            <RowNutrition
                              product={product}
                              sku={r.current}
                              quantity={r.line.quantity}
                            />
                          ) : null}
                        </View>
                        <View style={{ alignItems: 'flex-end', gap: 4 }}>
                          {!pack.ticked ? null : blocking ? (
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => setQuantity(r.line.skuId, 0, pack.packType)}
                              style={styles.removeBtn}
                            >
                              <T size={12} weight="semibold" color={colors.deep}>
                                Remove
                              </T>
                            </Pressable>
                          ) : (
                            <Stepper line={r} packType={pack.packType} />
                          )}
                          <T size={13} weight="bold">
                            {rupees(price * r.line.quantity)}
                          </T>
                        </View>
                      </View>
                      {pack.ticked
                        ? r.issues.map((issue) => (
                            <View
                              key={issue.type}
                              style={styles.issue}
                              accessibilityLiveRegion="polite"
                            >
                              <Icon as={AlertCircle} size={16} color={colors.deep} />
                              <T
                                size={12}
                                weight="semibold"
                                color={colors.deep}
                                style={{ flex: 1 }}
                              >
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
                                    size={12}
                                    weight="bold"
                                    color={colors.deep}
                                    style={{ textDecorationLine: 'underline' }}
                                  >
                                    OK
                                  </T>
                                </Pressable>
                              ) : null}
                            </View>
                          ))
                        : null}
                      {pack.ticked && r.issues.length === 0
                        ? serverIssues.map((issue) => (
                            <View
                              key={issue.type}
                              style={styles.issue}
                              accessibilityLiveRegion="polite"
                            >
                              <Icon as={AlertCircle} size={16} color={colors.deep} />
                              <T
                                size={12}
                                weight="semibold"
                                color={colors.deep}
                                style={{ flex: 1 }}
                              >
                                {quoteLineIssueMessage(issue)}
                              </T>
                            </View>
                          ))
                        : null}
                    </View>
                  );
                })}
              </View>
            </View>
          );
        })}

        <Pressable
          accessibilityRole="button"
          onPress={() => setSlotOpen(true)}
          style={[styles.card, styles.slotRow]}
          testID="cart-slot"
        >
          <IconBox icon={Clock} size={32} />
          <View style={{ flex: 1 }}>
            <T size={11} color={colors.ink2}>
              One delivery for the ticked packs
            </T>
            <T size={14} weight="bold">
              {delivery.headline ?? 'Choose a slot'}
            </T>
          </View>
          <T size={12.5} weight="semibold" color={colors.deep}>
            Change
          </T>
        </Pressable>

        <View style={[styles.card, { paddingHorizontal: 14, paddingVertical: 10 }]}>
          <T size={14} weight="bold" style={{ marginBottom: 2 }}>
            Bill details
          </T>
          {tickedPacks.map((pack) => {
            const server = quotePack.get(pack.packType);
            return (
              <View key={pack.packType} style={styles.billRow}>
                <Icon as={Package} size={14} color={colors.ink2} />
                <T size={13.5} style={{ flex: 1 }}>
                  {`${name(pack.packType)} · ${itemsText(pack.lines.length)}`}
                </T>
                <T size={13.5}>{rupees(server?.subtotalPaise ?? packEstimate(pack))}</T>
              </View>
            );
          })}
          <View style={styles.billRow}>
            <Icon as={Truck} size={14} color={colors.ink2} />
            <T size={13.5} style={{ flex: 1 }}>
              Delivery fee
            </T>
            {q ? (
              <T size={13.5} testID="cart-delivery-fee">
                {q.deliveryFeePaise === 0 ? 'Free' : rupees(q.deliveryFeePaise)}
              </T>
            ) : (
              <T size={12} color={colors.ink2}>
                Shown at checkout
              </T>
            )}
          </View>
          <View style={styles.dashed} />
          <View style={styles.billRow}>
            <T size={14} weight="bold" style={{ flex: 1 }}>
              {q ? 'To pay' : 'Estimated total'}
            </T>
            <T size={14} weight="bold" testID="cart-estimate">
              {rupees(q?.totalPaise ?? estimate)}
            </T>
          </View>
          <T size={11} color={colors.ink2} style={{ marginTop: 2 }}>
            {q
              ? q.tax.mode === 'inclusive'
                ? 'Prices include applicable taxes.'
                : 'Taxes, if any, are added at checkout.'
              : 'Final prices, fees and taxes are confirmed at checkout.'}
          </T>
        </View>

        {policy ? (
          <Pressable
            accessibilityRole="link"
            onPress={() =>
              router.push({ pathname: '/policy/[type]', params: { type: policy.type } })
            }
            style={[styles.card, styles.policyRow]}
            testID="cart-policy"
          >
            <View style={{ flex: 1 }}>
              <T size={13} weight="semibold">
                Cancellation policy
              </T>
              <T size={11} color={colors.ink2}>
                {`${policy.title} · version ${policy.version}`}
              </T>
            </View>
            <Icon as={ChevronRight} size={18} color={colors.ink2} />
          </Pressable>
        ) : null}

        {globalIssues.length ? (
          <View style={{ marginTop: 8, gap: 8 }}>
            {globalIssues.map((text) => (
              <View key={text} style={styles.issue} accessibilityLiveRegion="polite">
                <Icon as={AlertCircle} size={16} color={colors.deep} />
                <T size={12} weight="semibold" color={colors.deep} style={{ flex: 1 }}>
                  {text}
                </T>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.foot, { paddingBottom: insets.bottom + 8 }]}>
        {session ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(address ? '/addresses' : '/addresses/edit')}
            style={styles.addrStrip}
          >
            <Icon as={Home} size={17} color={colors.deep} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={11.5} weight="bold">
                {address ? `Delivering to ${addressLabel}` : 'Add a delivery address'}
              </T>
              {address ? (
                <T size={11.5} color={colors.ink2} numberOfLines={1}>
                  {address.line1}, {address.locality}
                </T>
              ) : null}
            </View>
            <T size={12.5} weight="semibold" color={colors.deep}>
              {address ? 'Change' : 'Add'}
            </T>
          </Pressable>
        ) : null}
        {tickedPacks.length === 0 ? (
          <Button compact label="Tick a pack to order" disabled />
        ) : changed > 0 || (revalidation.data && !ready) || quoteBlocked ? (
          <Button compact label="Review items to continue" disabled />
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
              <T size={15} weight="bold" color={colors.pure} style={{ lineHeight: 17 }}>
                {rupees(q?.totalPaise ?? estimate)}
              </T>
              <T size={10.5} weight="medium" color="rgba(255,255,255,0.9)">
                {q
                  ? `${tickedPacks.length} ${tickedPacks.length === 1 ? 'PACK' : 'PACKS'}`
                  : 'ESTIMATE'}
              </T>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <T size={15} weight="semibold" color={colors.pure}>
                {session ? 'Proceed to pay' : 'Log in to continue'}
              </T>
              <Icon as={ChevronRight} size={17} color={colors.pure} strokeWidth={2.4} />
            </View>
          </Pressable>
        )}
      </View>
      <SlotSheet visible={slotOpen} onClose={() => setSlotOpen(false)} />
      <FillPackSheet
        packType={fillFor ?? cart.selected}
        visible={fillFor !== null}
        onClose={() => setFillFor(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  card: {
    backgroundColor: colors.pure,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    marginTop: 8,
  },
  pack: {
    marginBottom: 0,
    marginTop: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.pure,
    overflow: 'hidden',
  },
  packOn: { borderColor: colors.orange, borderWidth: 2 },
  packHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  lines: { paddingHorizontal: 14, paddingTop: 2, paddingBottom: 4 },
  line: { paddingVertical: 7, gap: 6 },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lineRule: { borderTopWidth: 1, borderTopColor: colors.line },
  step: {
    height: 28,
    width: 78,
    borderRadius: 8,
    backgroundColor: colors.orange,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 7,
  },
  removeBtn: {
    height: 28,
    paddingHorizontal: 12,
    borderRadius: 8,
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
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  slotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  billRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
  dashed: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(0,0,0,0.2)',
    marginTop: 6,
    marginBottom: 2,
  },
  policyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  foot: {
    paddingHorizontal: 14,
    paddingTop: 8,
    backgroundColor: colors.pure,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    gap: 8,
  },
  addrStrip: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  payBtn: {
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.orange,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
});
