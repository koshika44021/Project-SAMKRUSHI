import type { DeliveryOtpData } from '@samkrushi/shared';
import { KeyRound } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Icon, T } from '@/components/ui';
import { fetchDeliveryCode } from '@/features/data/checkout';
import { ApiClientError } from '@/lib/api';
import { colors, radius } from '@/theme/tokens';

/**
 * "Share this code with the rider" (design 19, ANDROID §4.22). The code is
 * fetched only when the customer asks, kept in this component's state, and
 * read out digit by digit for TalkBack. It is never cached or logged.
 */
export function DeliveryCodeCard({
  orderId,
  riderName,
}: {
  orderId: string;
  riderName: string | null;
}) {
  const [code, setCode] = useState<DeliveryOtpData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const show = async () => {
    setLoading(true);
    setError(null);
    try {
      setCode(await fetchDeliveryCode(orderId));
    } catch (e) {
      setError(
        e instanceof ApiClientError ? e.message : 'The code could not be loaded. Try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.card} testID="delivery-code-card">
      <T size={13} color={colors.ink2}>
        {riderName
          ? `Share this code with ${riderName} at handover`
          : 'Share this code with the rider at handover'}
      </T>
      {code ? (
        <View style={styles.row}>
          <T
            size={36}
            weight="bold"
            style={{ letterSpacing: 10 }}
            accessibilityLabel={`Delivery code ${code.code.split('').join(' ')}`}
            testID="delivery-code"
          >
            {code.code}
          </T>
          <Icon as={KeyRound} size={26} color={colors.deep} />
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={() => void show()}
          disabled={loading}
          style={styles.button}
          testID="show-delivery-code"
        >
          {loading ? <ActivityIndicator color={colors.deep} /> : null}
          <T size={15} weight="semibold" color={colors.deep}>
            Show delivery code
          </T>
        </Pressable>
      )}
      {error ? (
        <T size={13} color={colors.deep} accessibilityLiveRegion="polite">
          {error}
        </T>
      ) : null}
      <T size={12} color={colors.ink2}>
        Only share it with the rider when you receive your order.
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.pure,
    borderRadius: radius.card,
    padding: 18,
    gap: 8,
    marginTop: 14,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  button: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.orange,
    borderRadius: radius.lg,
    paddingVertical: 12,
  },
});
