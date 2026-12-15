import {
  ORDER_STATUS_LABELS,
  type OrderStatus,
  type PaymentStatus,
  REFUND_STATUS_LABELS,
  type RefundStatus,
} from '@samkrushi/shared';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { T } from '@/components/ui';
import { isPhoto, productImageUrl } from '@/lib/images';
import { colors, radius } from '@/theme/tokens';

/** Up to four product thumbnails (designs 16, 18). Keys are public product-image keys. */
export function OrderThumbs({ keys, size = 52 }: { keys: (string | null)[]; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {keys.slice(0, 4).map((key, index) => {
        const url = productImageUrl(key);
        return (
          <View
            key={`${key ?? 'none'}-${index}`}
            style={[styles.thumb, { width: size, height: size }]}
          >
            {url ? (
              <Image
                source={{ uri: url }}
                style={isPhoto(url) ? styles.fill : styles.cut}
                contentFit={isPhoto(url) ? 'cover' : 'contain'}
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** Customer status pill (design 18): orange while in progress, black when cancelled. */
export function OrderStatusPill({ status }: { status: OrderStatus }) {
  const tone =
    status === 'cancelled' || status === 'returned' || status === 'delivery_failed'
      ? { bg: colors.ink, fg: colors.pure, border: colors.ink }
      : status === 'delivered'
        ? { bg: colors.pure, fg: colors.ink, border: colors.line }
        : { bg: colors.tint2, fg: colors.deep, border: colors.tint2 };
  return (
    <View style={[styles.pill, { backgroundColor: tone.bg, borderColor: tone.border }]}>
      <T size={10.5} weight="semibold" color={tone.fg}>
        {ORDER_STATUS_LABELS[status]}
      </T>
    </View>
  );
}

/** "Paid", "Refund completed", … for the order card subtitle. */
export function paymentLine(
  payment: PaymentStatus,
  refund: RefundStatus | null | undefined,
): string | null {
  if (refund) return REFUND_STATUS_LABELS[refund];
  if (payment === 'voided') return 'Not charged';
  return null;
}

const styles = StyleSheet.create({
  thumb: {
    borderRadius: radius.lg,
    backgroundColor: colors.tint,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fill: { width: '100%', height: '100%' },
  cut: { width: '84%', height: '84%' },
  // m2 density (`.tagk`): 20 px high, 10.5 px type.
  pill: {
    height: 20,
    justifyContent: 'center',
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: 7,
  },
});
