import { router } from 'expo-router';
import { ChevronRight, Wallet } from 'lucide-react-native';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, T } from '@/components/ui';
import { useSession } from '@/features/data/auth';
import { useOrderStatus } from '@/features/data/checkout';
import { timeIst } from '@/lib/format';
import { useCheckoutStore } from '@/store/checkout-store';
import { colors, radius } from '@/theme/tokens';

const STALE_WITHOUT_ORDER_MS = 24 * 3600_000;

/**
 * Pending checkout recovery (master §13.3). On launch, resume and reconnect
 * the stored order is checked with get-order-status: a terminal state clears
 * the record; an unpaid order still on hold offers to continue; a capture the
 * webhook confirmed shows as placed. Never creates an order by itself.
 */
export function PendingCheckoutBanner() {
  const pending = useCheckoutStore((s) => s.pending);
  const { session } = useSession();
  const status = useOrderStatus(session ? (pending?.orderId ?? null) : null, false);
  const order = status.data;

  useEffect(() => {
    if (!pending) return;
    if (!pending.orderId && Date.now() - Date.parse(pending.createdAt) > STALE_WITHOUT_ORDER_MS) {
      useCheckoutStore.getState().clear();
      return;
    }
    if (order && order.id === pending.orderId && order.status !== 'pending_payment') {
      // Confirmed or cancelled: nothing left to recover.
      useCheckoutStore.getState().clear();
    }
  }, [pending, order]);

  if (!pending?.orderId || !order || order.status !== 'pending_payment') return null;
  const held = order.payment.reservationExpiresAt
    ? timeIst(order.payment.reservationExpiresAt)
    : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Payment pending for order ${order.orderNumber}. Continue.`}
      onPress={() =>
        router.push({
          pathname: '/checkout/status',
          params: { orderId: order.id, outcome: 'dismissed' },
        })
      }
      style={styles.banner}
      testID="pending-checkout"
    >
      <Icon as={Wallet} size={20} color={colors.orange} />
      <View style={{ flex: 1 }}>
        <T size={13} weight="semibold" color={colors.pure}>
          Payment pending · #{order.orderNumber}
        </T>
        <T size={12} color="rgba(255,255,255,0.85)">
          {held ? `Your order is held until ${held}. Tap to continue.` : 'Tap to check your order.'}
        </T>
      </View>
      <Icon as={ChevronRight} size={20} color={colors.pure} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 12,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.lg,
    backgroundColor: colors.ink,
  },
});
