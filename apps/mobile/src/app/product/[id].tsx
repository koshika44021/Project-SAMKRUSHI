import { catalogProductSchema, type CatalogSku } from '@samkrushi/shared';
import { useQueries } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Info,
  Package,
  Search,
  Share2,
  Sun,
  Truck,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { z } from 'zod';
import { Dots, SectionHeader, Skeleton, StateView } from '@/components/blocks';
import {
  AboutValuesSheet,
  AllNutrients,
  HighlightRow,
  KeyNutrientTags,
  NutritionNote,
  skuNutrition,
} from '@/components/nutrition';
import { AddControl, ProductCard } from '@/components/product-card';
import { Button, Card, Icon, IconBox, RoundButton, T, Tag } from '@/components/ui';
import { queryKeys, useCatalog, useProductDetail } from '@/features/data/queries';
import { useDelivery } from '@/features/data/use-delivery';
import { usePackSummaries } from '@/features/data/use-packs';
import { apiGet } from '@/lib/api';
import { clockShort, dateParts, dayLabel, rupees, timeIst } from '@/lib/format';
import { isPhoto, resolveImageUrl } from '@/lib/images';
import { selectSelectedLines, useCartStore } from '@/store/cart-store';
import { useLocationStore } from '@/store/location-store';
import { colors, radius } from '@/theme/tokens';

const detailSchema = z.object({ businessDate: z.string(), product: catalogProductSchema });

/** Product detail (ANDROID §4.6, designs 11 and 25). */
export default function ProductScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const delivery = useDelivery();
  const setDeliveryDate = useLocationStore((s) => s.setDeliveryDate);
  const detail = useProductDetail(id, delivery.date, delivery.context?.zoneId);
  const product = detail.data?.product;
  const [picked, setSkuId] = useState<string | null>(null);
  const [imageIndex, setImageIndex] = useState(0);
  const sku: CatalogSku | undefined =
    product?.skus.find((s) => s.skuId === picked) ??
    product?.skus.find((s) => s.maxOrderable > 0) ??
    product?.skus[0];
  const skuId = sku?.skuId ?? null;
  const [aboutOpen, setAboutOpen] = useState(false);
  const values = product ? skuNutrition(product, sku) : null;
  const inCart = useCartStore(
    (s) => selectSelectedLines(s).find((l) => l.skuId === skuId)?.quantity ?? 0,
  );
  const add = useCartStore((s) => s.add);
  const packs = usePackSummaries();
  const packName = packs.name(packs.selected);
  const soldOut = product ? product.availabilityStatus === 'unavailable' : false;

  // Out of stock: check the next delivery dates with open slots (server truth).
  const otherDates = useMemo(
    () =>
      (delivery.slots.data?.days ?? [])
        .filter((d) => d.date !== delivery.date && d.slots.some((s) => s.state === 'available'))
        .map((d) => d.date)
        .slice(0, 3),
    [delivery.slots.data, delivery.date],
  );
  const alternatives = useQueries({
    queries: otherDates.map((date) => ({
      queryKey: queryKeys.product(id, date, delivery.context?.zoneId),
      queryFn: () =>
        apiGet('get-product-detail', detailSchema, {
          productId: id,
          businessDate: date,
          zoneId: delivery.context?.zoneId,
        }),
      enabled: soldOut,
    })),
  });

  const related = useCatalog(
    product && delivery.date
      ? {
          businessDate: delivery.date,
          zoneId: delivery.context?.zoneId,
          categoryCode: product.category.code,
          pageSize: 12,
        }
      : null,
  );
  const relatedItems = (related.data?.products ?? []).filter((p) => p.productId !== id);
  const cutoff = delivery.slots.data?.days
    .find((d) => d.date === delivery.date)
    ?.slots.find((s) => s.id === delivery.slot?.id)?.cutoffAt;

  if (detail.isLoading) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <Skeleton style={{ height: 320, borderRadius: 0 }} />
        <View style={{ padding: 16, gap: 12 }}>
          <Skeleton style={{ height: 28, width: '70%' }} />
          <Skeleton style={{ height: 80 }} />
        </View>
      </View>
    );
  }
  if (!product) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <View style={{ padding: 10 }}>
          <RoundButton icon={ArrowLeft} label="Back" onPress={() => router.back()} />
        </View>
        <StateView
          icon={Info}
          title={detail.isError ? "Couldn't load this product" : 'Product not found'}
          body={
            detail.isError
              ? 'Please check your connection and try again.'
              : 'It may no longer be sold.'
          }
          action={
            detail.isError
              ? { label: 'Try again', onPress: () => void detail.refetch() }
              : undefined
          }
        />
      </View>
    );
  }

  const images = product.images.length ? product.images : [];
  const firstOpen = otherDates.find((_, i) => {
    const status = alternatives[i]?.data?.product.availabilityStatus;
    return status === 'available' || status === 'limited';
  });
  const heroHeight = Math.round(width * 0.86);
  const dateText = delivery.date ? dayLabel(delivery.date, delivery.today) : '';

  return (
    <View style={styles.screen} testID="product-detail">
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        <View
          style={{ height: heroHeight, backgroundColor: soldOut ? colors.surface : colors.tint }}
        >
          <FlatList
            data={images}
            keyExtractor={(img) => img.url}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) =>
              setImageIndex(Math.round(e.nativeEvent.contentOffset.x / width))
            }
            renderItem={({ item }) => {
              const url = resolveImageUrl(item.url);
              const photo = isPhoto(url);
              return (
                <View
                  style={{
                    width,
                    height: heroHeight,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {url ? (
                    <Image
                      source={{ uri: url }}
                      style={
                        photo
                          ? { width, height: heroHeight }
                          : {
                              width: width * 0.7,
                              height: heroHeight * 0.7,
                              opacity: soldOut ? 0.6 : 1,
                            }
                      }
                      contentFit={photo ? 'cover' : 'contain'}
                      accessibilityLabel={item.altText}
                    />
                  ) : null}
                </View>
              );
            }}
          />
          <View style={[styles.heroBar, { top: insets.top + 8 }]}>
            <RoundButton
              icon={ArrowLeft}
              label="Back"
              onPress={() => router.back()}
              background={colors.pure}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <RoundButton
                icon={Search}
                label="Search"
                onPress={() => router.push('/search')}
                background={colors.pure}
              />
              <RoundButton
                icon={Share2}
                label="Share"
                background={colors.pure}
                onPress={() => void Share.share({ message: `${product.name} on SAMKRUSHI` })}
              />
            </View>
          </View>
          {soldOut ? (
            <View style={styles.soldTag}>
              <T size={14} weight="semibold" color={colors.pure}>
                Out of stock for {dateText.toLowerCase() === 'tomorrow' ? 'tomorrow' : dateText}
              </T>
            </View>
          ) : (
            <View style={{ position: 'absolute', bottom: 14, left: 0, right: 0 }}>
              <Dots count={images.length} active={imageIndex} />
            </View>
          )}
        </View>

        {!soldOut && images.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.thumbs}
          >
            {images.map((img, i) => {
              const url = resolveImageUrl(img.url);
              return (
                <View
                  key={img.url}
                  style={[styles.thumb, i === imageIndex ? styles.thumbOn : null]}
                >
                  {url ? (
                    <Image
                      source={{ uri: url }}
                      style={{ width: 44, height: 44 }}
                      contentFit="contain"
                    />
                  ) : null}
                </View>
              );
            })}
          </ScrollView>
        ) : null}

        <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
          {!soldOut ? (
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
              {delivery.headline ? (
                <View style={styles.etaTag}>
                  <Icon as={Sun} size={13} color={colors.deep} />
                  <T size={12} weight="semibold" color={colors.deep}>
                    {delivery.headline}
                  </T>
                </View>
              ) : null}
              <Tag label={product.category.name} tone="ok" />
            </View>
          ) : null}
          <T size={24} weight="bold" accessibilityRole="header" testID="product-name">
            {product.name}
          </T>
          <T size={14} color={colors.ink2}>
            {soldOut
              ? [sku?.label, product.category.name].filter(Boolean).join(' · ')
              : (product.localName ?? '')}
          </T>
          {values && !soldOut ? (
            <>
              <KeyNutrientTags amounts={values.amounts} />
              <HighlightRow highlights={values.highlights} />
            </>
          ) : null}

          {soldOut ? (
            <>
              <View style={styles.notice}>
                <Icon as={Info} size={20} color={colors.deep} />
                <T size={14} style={{ flex: 1, lineHeight: 20 }}>
                  Our farmers have run out for{' '}
                  {delivery.date
                    ? `${dateParts(delivery.date).day} ${dateParts(delivery.date).month}`
                    : 'this date'}
                  . It may be back for another date.
                </T>
              </View>
              {otherDates.length ? (
                <>
                  <T size={16} weight="semibold" style={{ marginTop: 22, marginBottom: 12 }}>
                    Available on
                  </T>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    {otherDates.map((date, i) => {
                      const alt = alternatives[i]?.data?.product;
                      const status = alt?.availabilityStatus;
                      const p = dateParts(date);
                      const ok = status === 'available' || status === 'limited';
                      return (
                        <Pressable
                          key={date}
                          accessibilityRole="button"
                          disabled={!ok}
                          onPress={() => setDeliveryDate(date)}
                          style={[styles.altDate, ok ? null : { opacity: 0.5 }]}
                        >
                          <T size={12} weight="semibold" color={colors.ink2}>
                            {p.weekday.toUpperCase()}
                          </T>
                          <T size={18} weight="bold">
                            {p.day} {p.month}
                          </T>
                          <T size={12} color={colors.ink2}>
                            {status === 'available'
                              ? 'In stock'
                              : status === 'limited'
                                ? 'Limited'
                                : status
                                  ? 'Sold out'
                                  : '…'}
                          </T>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : null}
            </>
          ) : (
            <>
              {sku ? <SizeSelect skus={product.skus} selected={sku} onSelect={setSkuId} /> : null}
              {values && sku ? (
                <>
                  <AllNutrients
                    amounts={values.amounts}
                    highlights={values.highlights}
                    sizeLabel={sku.label}
                  />
                  <NutritionNote
                    nutrition={values.nutrition}
                    sizeLabel={sku.label}
                    onAbout={() => setAboutOpen(true)}
                  />
                </>
              ) : null}
              {delivery.dayText && delivery.slot ? (
                <Card style={{ marginTop: 18 }}>
                  <View style={styles.infoRow}>
                    <IconBox icon={Truck} size={40} />
                    <View style={{ flex: 1 }}>
                      <T size={14} weight="medium">
                        Delivered{' '}
                        {delivery.dayText.toLowerCase() === 'tomorrow'
                          ? 'tomorrow'
                          : delivery.dayText}{' '}
                        by {clockShort(delivery.slot.endsAt)}
                      </T>
                      {cutoff ? (
                        <T size={12} color={colors.ink2}>
                          Order before {timeIst(cutoff)} the day before
                        </T>
                      ) : null}
                    </View>
                  </View>
                </Card>
              ) : null}
            </>
          )}

          {product.description ? (
            <>
              <T size={18} weight="bold" style={{ marginTop: 24, marginBottom: 8 }}>
                About this product
              </T>
              <T size={14} color={colors.ink2} style={{ lineHeight: 21 }}>
                {product.description}
              </T>
            </>
          ) : null}
        </View>

        {relatedItems.length ? (
          <View style={{ paddingHorizontal: 16, paddingTop: 26 }}>
            <SectionHeader
              title="You may also like"
              action={{
                onPress: () =>
                  router.push({
                    pathname: '/category/[code]',
                    params: { code: product.category.code },
                  }),
              }}
            />
            <FlatList
              data={relatedItems}
              keyExtractor={(p) => p.productId}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingRight: 16 }}
              style={{ marginRight: -16 }}
              renderItem={({ item }) => <ProductCard product={item} width={150} />}
            />
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.foot, { paddingBottom: insets.bottom + 10 }]}>
        {soldOut ? (
          <Button
            label={
              firstOpen
                ? `Shop for ${Number(dateParts(firstOpen).day)} ${dateParts(firstOpen).month}`
                : 'Not available soon'
            }
            disabled={!firstOpen}
            onPress={() => firstOpen && setDeliveryDate(firstOpen)}
            style={{ flex: 1 }}
            testID="shop-other-date"
          />
        ) : sku ? (
          <>
            <View style={{ minWidth: 64 }}>
              <T size={11} color={colors.ink2}>
                {sku.label}
              </T>
              <T size={18} weight="bold">
                {rupees(sku.pricePaise)}
              </T>
            </View>
            {inCart > 0 ? (
              <View style={{ flex: 1, alignItems: 'flex-end' }}>
                <AddControl product={product} sku={sku} size="row" />
              </View>
            ) : (
              // Items go into the selected pack (ADR-0021 §3; design m2-app 15).
              <Button
                compact
                label={`Add to ${packName}`}
                icon={<Icon as={Package} size={18} color={colors.pure} strokeWidth={2.2} />}
                disabled={sku.maxOrderable === 0}
                style={{ flex: 1 }}
                testID="add-to-cart"
                onPress={() =>
                  add({
                    sku,
                    productId: product.productId,
                    productName: product.name,
                    imageUrl: resolveImageUrl(product.images[0]?.url),
                    quantity: sku.minOrderPacks,
                  })
                }
              />
            )}
          </>
        ) : null}
      </View>
      <AboutValuesSheet visible={aboutOpen} onClose={() => setAboutOpen(false)} />
    </View>
  );
}

/** "₹60 per kg" for sizes sold by weight. */
function perKg(sku: CatalogSku): string | null {
  if (!sku.netGrams || sku.netGramsApprox) return null;
  const grams = Number(sku.netGrams);
  return grams > 0 ? `${rupees(Math.round((sku.pricePaise * 1000) / grams))} per kg` : null;
}

/** Size dropdown (design 17, decision 85): replaces the size boxes; sold-out sizes can't be picked. */
function SizeSelect({
  skus,
  selected,
  onSelect,
}: {
  skus: CatalogSku[];
  selected: CatalogSku;
  onSelect: (skuId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const unit = perKg(selected);
  return (
    <View style={{ marginTop: 14 }}>
      <View style={styles.sizeRow}>
        <T size={13} color={colors.ink2}>
          Size
        </T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Size ${selected.label}, ${rupees(selected.pricePaise)}. Change size`}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((v) => !v)}
          style={styles.sizeButton}
          testID="size-select"
        >
          <T size={15} weight="semibold">
            {`${selected.label} · ${rupees(selected.pricePaise)}`}
          </T>
          <Icon as={open ? ChevronUp : ChevronDown} size={18} />
        </Pressable>
        <View style={{ flex: 1 }} />
        {unit ? (
          <T size={12.5} color={colors.ink2}>
            {unit}
          </T>
        ) : null}
      </View>
      {open ? (
        <View accessibilityRole="radiogroup" style={styles.sizeMenu}>
          {skus.map((s, index) => {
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
                  setOpen(false);
                }}
                style={[
                  styles.sizeOption,
                  index ? styles.sizeLine : null,
                  on ? { backgroundColor: colors.tint } : null,
                  off ? { opacity: 0.5 } : null,
                ]}
                testID={`pack-${s.skuCode}`}
              >
                <T size={14} weight={on ? 'semibold' : 'medium'} style={{ flex: 1 }}>
                  {s.label}
                </T>
                {s.availabilityStatus === 'limited' && !off ? (
                  <T size={11.5} weight="semibold" color={colors.deep}>
                    {`Only ${s.maxOrderable} left`}
                  </T>
                ) : null}
                <T size={14} weight="bold">
                  {off ? 'Sold out' : rupees(s.pricePaise)}
                </T>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  sizeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sizeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.orange,
    backgroundColor: colors.tint,
  },
  sizeMenu: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    backgroundColor: colors.pure,
    overflow: 'hidden',
  },
  sizeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  sizeLine: { borderTopWidth: 1, borderTopColor: colors.line },
  heroBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  soldTag: {
    position: 'absolute',
    bottom: 18,
    alignSelf: 'center',
    backgroundColor: colors.ink,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  thumbs: { gap: 10, paddingHorizontal: 16, paddingTop: 12 },
  thumb: {
    width: 60,
    height: 60,
    borderRadius: 12,
    backgroundColor: colors.tint,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbOn: { borderColor: colors.orange, borderWidth: 2 },
  etaTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.tint2,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  notice: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    backgroundColor: colors.tint,
    borderRadius: radius.xl,
    padding: 16,
    marginTop: 20,
  },
  altDate: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.pure,
  },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  foot: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingTop: 8,
    backgroundColor: colors.pure,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
});
