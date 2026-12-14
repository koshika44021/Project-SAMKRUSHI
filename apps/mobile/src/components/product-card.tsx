import type { CatalogProduct, CatalogSku } from '@samkrushi/shared';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Minus, Plus, Sun } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { rupees } from '@/lib/format';
import { isPhoto, resolveImageUrl } from '@/lib/images';
import { useCartStore } from '@/store/cart-store';
import { colors, radius, shadow } from '@/theme/tokens';
import { CardNutrition } from './nutrition';
import { Icon, T, Tag } from './ui';

/** First orderable pack, else the first pack (shown as out of stock). */
export function defaultSku(product: CatalogProduct): CatalogSku | undefined {
  return product.skus.find((s) => s.maxOrderable > 0) ?? product.skus[0];
}

/**
 * ADD button that turns into an orange stepper (mockups `.add` / `.step`).
 * Quantities follow the pack's min/step and never exceed the server's
 * maxOrderable. The cart is local and is never a reservation.
 */
export function AddControl({
  product,
  sku,
  size = 'card',
}: {
  product: CatalogProduct;
  sku: CatalogSku;
  size?: 'card' | 'row';
}) {
  const quantity = useCartStore(
    (s) => s.cart.lines.find((l) => l.skuId === sku.skuId)?.quantity ?? 0,
  );
  const add = useCartStore((s) => s.add);
  const setQuantity = useCartStore((s) => s.setQuantity);
  const soldOut = sku.maxOrderable === 0 || sku.availabilityStatus === 'unavailable';
  const imageUrl = resolveImageUrl(product.images[0]?.url);

  if (quantity > 0) {
    const canAdd = quantity + sku.orderStepPacks <= sku.maxOrderable;
    const next = quantity - sku.orderStepPacks;
    return (
      <View style={[styles.step, size === 'row' ? styles.stepRow : null]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove one ${product.name}`}
          hitSlop={8}
          onPress={() => setQuantity(sku.skuId, next < sku.minOrderPacks ? 0 : next)}
        >
          <Icon as={Minus} size={16} color={colors.pure} strokeWidth={2.5} />
        </Pressable>
        <T size={14} weight="bold" color={colors.pure} testID={`qty-${sku.skuCode}`}>
          {quantity}
        </T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Add one more ${product.name}`}
          accessibilityState={{ disabled: !canAdd }}
          disabled={!canAdd}
          hitSlop={8}
          style={{ opacity: canAdd ? 1 : 0.45 }}
          onPress={() => setQuantity(sku.skuId, quantity + sku.orderStepPacks)}
        >
          <Icon as={Plus} size={16} color={colors.pure} strokeWidth={2.5} />
        </Pressable>
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        soldOut ? `${product.name} is out of stock` : `Add ${product.name} to cart`
      }
      accessibilityState={{ disabled: soldOut }}
      disabled={soldOut}
      onPress={() =>
        add({
          sku,
          productId: product.productId,
          productName: product.name,
          imageUrl,
          quantity: sku.minOrderPacks,
        })
      }
      style={[styles.add, size === 'row' ? styles.addRow : null, soldOut ? styles.addOff : null]}
      testID={`add-${sku.skuCode}`}
    >
      <T
        size={13}
        weight="bold"
        color={soldOut ? colors.ink3 : colors.deep}
        style={{ letterSpacing: 0.3 }}
      >
        {soldOut ? 'SOLD OUT' : 'ADD'}
      </T>
    </Pressable>
  );
}

/** Product card (mockups `.pc`): tile with cut-out, ADD/stepper, pack, price, name, delivery line. */
export function ProductCard({
  product,
  width,
  deliveryText,
  badge,
}: {
  product: CatalogProduct;
  width?: number;
  deliveryText?: string | null;
  badge?: string;
}) {
  const sku = defaultSku(product);
  if (!sku) return null;
  const url = resolveImageUrl(product.images[0]?.url);
  const photo = isPhoto(url);
  const limited = sku.availabilityStatus === 'limited';
  return (
    <View
      style={[{ width }, !width ? { flex: 1 } : null]}
      testID={`product-${product.productCode}`}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${product.name}, ${sku.label}, ${rupees(sku.pricePaise)}`}
        onPress={() =>
          router.push({ pathname: '/product/[id]', params: { id: product.productId } })
        }
      >
        <View style={[styles.tile, width ? { height: width } : { aspectRatio: 1 }]}>
          <View style={styles.tileClip}>
            {url ? (
              <Image
                source={{ uri: url }}
                style={photo ? styles.photo : styles.cutout}
                contentFit={photo ? 'cover' : 'contain'}
                accessibilityIgnoresInvertColors
                transition={150}
              />
            ) : null}
          </View>
          {badge ? (
            <View style={styles.badge}>
              <T size={9.5} weight="semibold" color={colors.pure} style={{ letterSpacing: 0.3 }}>
                {badge}
              </T>
            </View>
          ) : null}
        </View>
      </Pressable>
      <View style={styles.addWrap}>
        <AddControl product={product} sku={sku} />
      </View>
      <View style={styles.meta}>
        <Tag label={sku.label} />
        <T size={15} weight="bold" style={{ marginTop: 6 }}>
          {rupees(sku.pricePaise)}
        </T>
        <T size={13} weight="medium" numberOfLines={2} style={styles.name}>
          {product.name}
        </T>
        <CardNutrition product={product} sku={sku} />
        {limited ? (
          <T size={11} weight="semibold" color={colors.deep} style={{ marginTop: 4 }}>
            Only {sku.maxOrderable} left
          </T>
        ) : deliveryText ? (
          <View style={styles.eta}>
            <Icon as={Sun} size={12} color={colors.deep} />
            <T size={11} color={colors.ink2}>
              {deliveryText}
            </T>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { borderRadius: radius.lg, backgroundColor: colors.tint },
  tileClip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius.lg,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cutout: { width: '84%', height: '84%' },
  photo: { width: '100%', height: '100%' },
  badge: {
    position: 'absolute',
    top: 0,
    left: 0,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderTopLeftRadius: radius.lg,
    borderBottomRightRadius: 10,
    backgroundColor: colors.deep,
  },
  addWrap: { alignItems: 'flex-end', marginTop: -18, marginRight: 6, zIndex: 3 },
  add: {
    height: 32,
    minWidth: 66,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: colors.pure,
    borderWidth: 1.5,
    borderColor: colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  addRow: { minWidth: 76 },
  addOff: { borderColor: colors.lineStrong },
  step: {
    height: 32,
    width: 84,
    borderRadius: radius.md,
    backgroundColor: colors.orange,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    ...shadow.orange,
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  stepRow: { width: 92 },
  meta: { paddingTop: 4, paddingHorizontal: 2 },
  name: { marginTop: 2, minHeight: 34 },
  eta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
});
