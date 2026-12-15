import { type CatalogProduct, type CatalogSku, DAY_PACK_NAMES } from '@samkrushi/shared';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ChevronDown, Minus, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { rupees } from '@/lib/format';
import { isPhoto, resolveImageUrl } from '@/lib/images';
import { selectSelectedLines, useCartStore } from '@/store/cart-store';
import { colors, radius, shadow } from '@/theme/tokens';
import { Sheet } from './blocks';
import { CardNutrition } from './nutrition';
import { Icon, T } from './ui';

/** First orderable size, else the first size (shown as out of stock). */
export function defaultSku(product: CatalogProduct): CatalogSku | undefined {
  return product.skus.find((s) => s.maxOrderable > 0) ?? product.skus[0];
}

/**
 * ADD button that turns into an orange stepper (mockups `.add` / `.step`,
 * 28 px in the m2 density). Quantities are those of the selected pack, follow
 * the size's min/step and never exceed the server's maxOrderable less what
 * the cart's other packs hold (decision 101). The cart is local and is never
 * a reservation.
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
    (s) => selectSelectedLines(s).find((l) => l.skuId === sku.skuId)?.quantity ?? 0,
  );
  const inOtherPacks = useCartStore((s) =>
    s.cart.packs.reduce(
      (sum, p) =>
        p.packType === s.cart.selected
          ? sum
          : sum + (p.lines.find((l) => l.skuId === sku.skuId)?.quantity ?? 0),
      0,
    ),
  );
  const selected = useCartStore((s) => s.cart.selected);
  const add = useCartStore((s) => s.add);
  const setQuantity = useCartStore((s) => s.setQuantity);
  const soldOut = sku.maxOrderable === 0 || sku.availabilityStatus === 'unavailable';
  const room = sku.maxOrderable - inOtherPacks;
  const imageUrl = resolveImageUrl(product.images[0]?.url);

  if (quantity > 0) {
    const canAdd = quantity + sku.orderStepPacks <= room;
    const next = quantity - sku.orderStepPacks;
    return (
      <View style={[styles.step, size === 'row' ? styles.stepRow : null]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove one ${product.name}`}
          hitSlop={8}
          onPress={() => setQuantity(sku.skuId, next < sku.minOrderPacks ? 0 : next)}
        >
          <Icon as={Minus} size={14} color={colors.pure} strokeWidth={2.6} />
        </Pressable>
        <T size={13} weight="bold" color={colors.pure} testID={`qty-${sku.skuCode}`}>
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
          <Icon as={Plus} size={14} color={colors.pure} strokeWidth={2.6} />
        </Pressable>
      </View>
    );
  }
  const off = soldOut || room < sku.minOrderPacks;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        soldOut
          ? `${product.name} is out of stock`
          : `Add ${product.name} to your ${DAY_PACK_NAMES[selected]}`
      }
      accessibilityState={{ disabled: off }}
      disabled={off}
      onPress={() =>
        add({
          sku,
          productId: product.productId,
          productName: product.name,
          imageUrl,
          quantity: sku.minOrderPacks,
        })
      }
      style={[styles.add, size === 'row' ? styles.addRow : null, off ? styles.addOff : null]}
      testID={`add-${sku.skuCode}`}
    >
      <T
        size={12}
        weight="bold"
        color={off ? colors.ink3 : colors.deep}
        style={{ letterSpacing: 0.3 }}
      >
        {soldOut ? 'SOLD OUT' : 'ADD'}
      </T>
    </Pressable>
  );
}

/** "500 g ⌄" on a card (decision 85): opens the sizes when the product has more than one. */
function SizeChip({
  product,
  sku,
  onPress,
}: {
  product: CatalogProduct;
  sku: CatalogSku;
  onPress: () => void;
}) {
  const many = product.skus.length > 1;
  return (
    <Pressable
      accessibilityRole={many ? 'button' : 'text'}
      accessibilityLabel={many ? `Size ${sku.label}. Change size` : `Size ${sku.label}`}
      disabled={!many}
      hitSlop={6}
      onPress={onPress}
      style={styles.size}
      testID={`size-${product.productCode}`}
    >
      <T size={10.5} weight="semibold" color={colors.ink2} numberOfLines={1}>
        {sku.label}
      </T>
      {many ? <Icon as={ChevronDown} size={11} color={colors.ink2} strokeWidth={2.4} /> : null}
    </Pressable>
  );
}

/** The sizes of one product with their prices; sold-out sizes can't be picked. */
function SizeSheet({
  product,
  selected,
  visible,
  onClose,
  onSelect,
}: {
  product: CatalogProduct;
  selected: CatalogSku;
  visible: boolean;
  onClose: () => void;
  onSelect: (skuId: string) => void;
}) {
  return (
    <Sheet
      compact
      visible={visible}
      onClose={onClose}
      title={product.name}
      subtitle="Choose a size"
    >
      <View accessibilityRole="radiogroup" style={styles.sizeMenu}>
        {product.skus.map((s, index) => {
          const on = s.skuId === selected.skuId;
          const off = s.maxOrderable === 0;
          return (
            <Pressable
              key={s.skuId}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: off }}
              disabled={off}
              onPress={() => {
                onSelect(s.skuId);
                onClose();
              }}
              style={[
                styles.sizeOption,
                index ? styles.sizeLine : null,
                on ? { backgroundColor: colors.tint } : null,
                off ? { opacity: 0.5 } : null,
              ]}
              testID={`card-size-${s.skuCode}`}
            >
              <T size={13.5} weight={on ? 'semibold' : 'medium'} style={{ flex: 1 }}>
                {s.label}
              </T>
              {s.availabilityStatus === 'limited' && !off ? (
                <T size={11} weight="semibold" color={colors.deep}>
                  {`Only ${s.maxOrderable} left`}
                </T>
              ) : null}
              <T size={13.5} weight="bold">
                {off ? 'Sold out' : rupees(s.pricePaise)}
              </T>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

/**
 * Product card in the m2 density (mockups `.pcn`, decision 86): a 100 px tile
 * with the ADD/stepper on its edge, the size with a dropdown and the price,
 * the name, the key nutrient values and highlights (decision 84). Adds go to
 * the selected pack (ADR-0021 §3).
 */
export function ProductCard({
  product,
  width,
  badge,
  onOpen,
}: {
  product: CatalogProduct;
  width?: number;
  badge?: string;
  /** Called before the product page opens (Search remembers the query). */
  onOpen?: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [sizesOpen, setSizesOpen] = useState(false);
  const sku = product.skus.find((s) => s.skuId === picked) ?? defaultSku(product);
  if (!sku) return null;
  const url = resolveImageUrl(product.images[0]?.url);
  const photo = isPhoto(url);
  const limited = sku.availabilityStatus === 'limited' && sku.maxOrderable > 0;
  const open = () => {
    onOpen?.();
    router.push({ pathname: '/product/[id]', params: { id: product.productId } });
  };
  return (
    <View
      style={[{ width }, !width ? { flex: 1, minWidth: 0 } : null]}
      testID={`product-${product.productCode}`}
    >
      <View style={styles.tileWrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${product.name}, ${sku.label}, ${rupees(sku.pricePaise)}`}
          onPress={open}
          style={styles.tile}
        >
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
              <T size={9} weight="semibold" color={colors.pure} style={{ letterSpacing: 0.3 }}>
                {badge}
              </T>
            </View>
          ) : null}
        </Pressable>
        <View style={styles.addWrap}>
          <AddControl product={product} sku={sku} />
        </View>
      </View>
      <Pressable accessibilityRole="button" onPress={open} style={styles.meta}>
        <View style={styles.row1}>
          <SizeChip product={product} sku={sku} onPress={() => setSizesOpen(true)} />
          <T size={14} weight="bold">
            {rupees(sku.pricePaise)}
          </T>
        </View>
        <T size={12} weight="medium" numberOfLines={1} style={styles.name}>
          {product.name}
        </T>
        <CardNutrition product={product} sku={sku} />
        {limited ? (
          <T size={10.5} weight="semibold" color={colors.deep} style={{ marginTop: 3 }}>
            Only {sku.maxOrderable} left
          </T>
        ) : null}
      </Pressable>
      {product.skus.length > 1 ? (
        <SizeSheet
          product={product}
          selected={sku}
          visible={sizesOpen}
          onClose={() => setSizesOpen(false)}
          onSelect={setPicked}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // The stepper hangs 12 px below the tile; the wrapper includes that strip so
  // the whole control stays touchable on Android.
  tileWrap: { paddingBottom: 12 },
  tile: { height: 100, borderRadius: 12, backgroundColor: colors.tint },
  tileClip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cutout: { width: '78%', height: '86%' },
  photo: { width: '100%', height: '100%' },
  badge: {
    position: 'absolute',
    top: 0,
    left: 0,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderTopLeftRadius: 12,
    borderBottomRightRadius: 9,
    backgroundColor: colors.deep,
  },
  addWrap: { position: 'absolute', right: 5, bottom: 0, zIndex: 3 },
  add: {
    height: 28,
    minWidth: 56,
    paddingHorizontal: 10,
    borderRadius: 8,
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
    height: 28,
    width: 72,
    borderRadius: 8,
    backgroundColor: colors.orange,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    ...shadow.orange,
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  stepRow: { width: 92 },
  meta: { paddingTop: 3, paddingHorizontal: 1 },
  row1: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  size: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
    height: 20,
    paddingLeft: 6,
    paddingRight: 3,
    borderRadius: 6,
    backgroundColor: colors.surface,
    flexShrink: 1,
  },
  name: { marginTop: 3, lineHeight: 16 },
  sizeMenu: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginBottom: 6,
  },
  sizeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  sizeLine: { borderTopWidth: 1, borderTopColor: colors.line },
});
