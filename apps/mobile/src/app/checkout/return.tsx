import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { isPaymentBrowserOpen } from '@/features/data/checkout';
import { useCheckoutStore } from '@/store/checkout-store';
import { colors } from '@/theme/tokens';

/**
 * Hosted payment return link (`<scheme>://checkout/return?orderId=&result=`,
 * ADR-0008). The `result` is only a hint. While the payment browser is open
 * the auth session already handles the return, so this screen just steps
 * aside; after a cold start (process death during payment) it opens the
 * server status of the order.
 */
export default function PaymentReturnScreen() {
  const { orderId, result } = useLocalSearchParams<{ orderId?: string; result?: string }>();

  useEffect(() => {
    if (isPaymentBrowserOpen()) {
      if (router.canGoBack()) router.back();
      return;
    }
    const id = orderId ?? useCheckoutStore.getState().pending?.orderId;
    if (!id) {
      router.replace('/(tabs)');
      return;
    }
    router.replace({
      pathname: '/checkout/status',
      params: { orderId: id, outcome: result === 'success' ? 'returned' : 'dismissed' },
    });
  }, [orderId, result]);

  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.white,
      }}
    >
      <ActivityIndicator color={colors.orange} />
    </View>
  );
}
