import type { PaymentMethod } from '@samkrushi/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Banknote, Lock, ShieldCheck, Wallet } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppBar, Button, Icon, IconBox, T } from '@/components/ui';
import { checkoutKeys, openHostedCheckout, placeOrder } from '@/features/data/checkout';
import { useCheckout } from '@/features/data/use-checkout';
import { ApiClientError } from '@/lib/api';
import { rupees } from '@/lib/format';
import { resolveImageUrl } from '@/lib/images';
import { colors, radius } from '@/theme/tokens';

/**
 * Payment (ANDROID §4.14, design 15). Shows the SERVER total and the payment
 * methods the server allows (COD only when policy permits). "Pay" persists the
 * idempotency key, calls create-order (stock + slot reserved on the server),
 * then opens the hosted Razorpay page. The outcome is read from the server
 * on the next screen; nothing here marks an order paid.
 */
export default function PaymentScreen() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [method, setMethod] = useState<PaymentMethod>('online');
  const { delivery, lines, input, quote } = useCheckout(method);
  const [busy, setBusy] = useState(false);
  const q = quote.data;
  const cod = q?.paymentMethods.find((m) => m.method === 'cod');
  const packs = lines.reduce((sum, l) => sum + l.quantity, 0);

  const pay = async () => {
    if (!q || !input || !q.canPlaceOrder) {
      router.back();
      return;
    }
    setBusy(true);
    try {
      const images = lines
        .map((l) => resolveImageUrl(l.snapshot.imageUrl))
        .filter((u): u is string => Boolean(u));
      const result = await placeOrder(input, q, images);
      if (result.kind === 'quote_changed') {
        queryClient.setQueryData(checkoutKeys.quote(input), result.quote);
        Alert.alert(
          'Your order changed',
          result.reason === 'expired'
            ? 'Prices are rechecked before you pay. Please review your order again.'
            : 'Prices, stock or the delivery slot changed since you reviewed your order. Please check it again.',
          [{ text: 'Review order', onPress: () => router.back() }],
        );
        return;
      }
      const { order, paymentAction } = result.data;
      const outcome =
        paymentAction.type === 'hosted_checkout'
          ? await openHostedCheckout(paymentAction)
          : 'returned';
      router.replace({ pathname: '/checkout/status', params: { orderId: order.id, outcome } });
    } catch (error) {
      Alert.alert(
        'Payment could not start',
        error instanceof ApiClientError ? error.message : 'Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <AppBar
        title="Payment"
        subtitle={`${packs} ${packs === 1 ? 'item' : 'items'}${delivery.headline ? ` · ${delivery.headline}` : ''}`}
        onBack={() => router.back()}
        line
        right={
          <View style={{ alignItems: 'flex-end' }}>
            <T size={12} color={colors.ink2}>
              To pay
            </T>
            <T size={18} weight="bold" testID="payment-total">
              {q ? rupees(q.totalPaise) : '…'}
            </T>
          </View>
        }
      />
      <ScrollView
        style={{ backgroundColor: colors.surface }}
        contentContainerStyle={{ padding: 16 }}
      >
        <T size={13} weight="semibold" color={colors.ink2} style={styles.caps}>
          RECOMMENDED
        </T>
        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ checked: method === 'online' }}
          onPress={() => setMethod('online')}
          style={[styles.option, method === 'online' ? styles.optionOn : null]}
          testID="pay-online"
        >
          <View style={styles.optionHead}>
            <IconBox icon={Wallet} size={48} />
            <View style={{ flex: 1 }}>
              <T size={16} weight="semibold">
                Pay online
              </T>
              <T size={13} color={colors.ink2}>
                UPI, cards, net banking
              </T>
            </View>
            <Radio on={method === 'online'} />
          </View>
          <View style={styles.chips}>
            {['UPI', 'Cards', 'Net banking'].map((label) => (
              <View key={label} style={styles.chip}>
                <T size={12} weight="bold">
                  {label}
                </T>
              </View>
            ))}
          </View>
        </Pressable>

        <T size={13} weight="semibold" color={colors.ink2} style={[styles.caps, { marginTop: 22 }]}>
          OTHER OPTIONS
        </T>
        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ checked: method === 'cod', disabled: !cod?.available }}
          disabled={!cod?.available}
          onPress={() => setMethod('cod')}
          style={[
            styles.option,
            method === 'cod' ? styles.optionOn : null,
            !cod?.available ? { opacity: 0.55 } : null,
          ]}
          testID="pay-cod"
        >
          <View style={styles.optionHead}>
            <IconBox icon={Banknote} size={48} />
            <View style={{ flex: 1 }}>
              <T size={16} weight="semibold">
                Cash on delivery
              </T>
              <T size={13} color={colors.ink2}>
                {cod?.available ? 'Pay when your order arrives' : 'Not available for this order'}
              </T>
            </View>
            <Radio on={method === 'cod'} />
          </View>
        </Pressable>

        <View style={styles.note}>
          <Icon as={ShieldCheck} size={20} color={colors.deep} />
          <T size={13} color={colors.ink2} style={{ flex: 1 }}>
            {method === 'online'
              ? "You'll pay on a secure Razorpay page and come straight back to SAMKRUSHI."
              : 'Keep the exact amount ready. Your order is confirmed now.'}
          </T>
        </View>
        {q && !q.canPlaceOrder ? (
          <T size={13} weight="semibold" color={colors.deep} style={{ marginTop: 12 }}>
            Your order needs a review before payment.
          </T>
        ) : null}
      </ScrollView>
      <View style={[styles.foot, { paddingBottom: insets.bottom + 10 }]}>
        <Button
          label={
            q
              ? method === 'online'
                ? `Pay ${rupees(q.totalPaise)} securely`
                : `Place order · ${rupees(q.totalPaise)}`
              : 'Checking your order…'
          }
          loading={busy}
          disabled={!q || quote.isFetching || !q.canPlaceOrder}
          onPress={() => void pay()}
          trailing={
            method === 'online' && q ? <Icon as={Lock} size={18} color={colors.pure} /> : null
          }
          testID="pay-submit"
        />
      </View>
    </View>
  );
}

function Radio({ on }: { on: boolean }) {
  return (
    <View style={[styles.radio, on ? styles.radioOn : null]}>
      {on ? <View style={styles.radioDot} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  caps: { letterSpacing: 1, marginBottom: 10 },
  option: {
    backgroundColor: colors.pure,
    borderRadius: radius.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    padding: 16,
  },
  optionOn: { borderColor: colors.orange, borderWidth: 2 },
  optionHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12, marginLeft: 62 },
  chip: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: colors.pure,
  },
  radio: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.orange, backgroundColor: colors.orange },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.pure },
  note: { flexDirection: 'row', gap: 10, marginTop: 22, paddingHorizontal: 4 },
  foot: {
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: colors.pure,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
});
