import type { CatalogProduct } from '@samkrushi/shared';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowUpDown, ChevronDown, Search, Sun } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CartBar, Skeleton, StateView } from '@/components/blocks';
import { defaultSku, ProductCard } from '@/components/product-card';
import { AppBar, Icon, RoundButton, T } from '@/components/ui';
import { useCatalog, useCategories } from '@/features/data/queries';
import { useDelivery } from '@/features/data/use-delivery';
import { clockShort } from '@/lib/format';
import { isPhoto, productImageUrl } from '@/lib/images';
import { colors, radius } from '@/theme/tokens';

const SORTS = [
  { key: 'relevance', label: 'Sort' },
  { key: 'price-asc', label: 'Price: low to high' },
  { key: 'price-desc', label: 'Price: high to low' },
] as const;
type SortKey = (typeof SORTS)[number]['key'];

const price = (p: CatalogProduct) => defaultSku(p)?.pricePaise ?? 0;

/** Category listing (ANDROID §4.4, design 09). */
export default function CategoryScreen() {
  const insets = useSafeAreaInsets();
  const { code } = useLocalSearchParams<{ code: string }>();
  const categories = useCategories();
  const delivery = useDelivery();
  const [sort, setSort] = useState<SortKey>('relevance');
  const tree = categories.data;
  const current = tree?.byCode.get(code);
  const group = tree?.groupOf(code) ?? null;
  const siblings = group ? (tree?.groups.find((g) => g.group.id === group.id)?.children ?? []) : [];
  const railItems = group ? [group, ...siblings] : [];

  const catalog = useCatalog(
    delivery.date
      ? {
          businessDate: delivery.date,
          zoneId: delivery.context?.zoneId,
          categoryCode: code,
          pageSize: 100,
        }
      : null,
  );
  const products = useMemo(() => {
    const list = [...(catalog.data?.products ?? [])];
    if (sort === 'price-asc') list.sort((a, b) => price(a) - price(b));
    if (sort === 'price-desc') list.sort((a, b) => price(b) - price(a));
    return list;
  }, [catalog.data, sort]);
  const deliveryText =
    delivery.dayText && delivery.slot
      ? `${delivery.dayText}, ${clockShort(delivery.slot.startsAt)}`
      : delivery.dayText;
  const title = current ? (current.parent_id ? current.name : current.name) : 'Products';
  const nextSort = () => {
    const i = SORTS.findIndex((s) => s.key === sort);
    setSort(SORTS[(i + 1) % SORTS.length]?.key ?? 'relevance');
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <AppBar
        title={title}
        subtitle={
          catalog.data
            ? `${catalog.data.pagination?.totalItems ?? products.length} items`
            : undefined
        }
        onBack={() => router.back()}
        right={<RoundButton icon={Search} label="Search" onPress={() => router.push('/search')} />}
        line
      />
      <View style={{ flex: 1, flexDirection: 'row' }}>
        {railItems.length ? (
          <ScrollView
            style={styles.rail}
            contentContainerStyle={{ paddingBottom: 90 }}
            showsVerticalScrollIndicator={false}
          >
            {railItems.map((c) => {
              const on = c.code === code;
              const url = productImageUrl(c.image_storage_key);
              return (
                <Pressable
                  key={c.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  onPress={() => router.setParams({ code: c.code })}
                  style={[styles.railItem, on ? styles.railOn : null]}
                >
                  {on ? <View style={styles.railBar} /> : null}
                  <View style={styles.railImg}>
                    {url ? (
                      <Image
                        source={{ uri: url }}
                        style={isPhoto(url) ? styles.fill : styles.railCut}
                        contentFit={isPhoto(url) ? 'cover' : 'contain'}
                      />
                    ) : null}
                  </View>
                  <T
                    size={11}
                    weight={on ? 'semibold' : 'medium'}
                    color={on ? colors.ink : colors.ink2}
                    style={{ textAlign: 'center' }}
                    numberOfLines={2}
                  >
                    {c.id === group?.id ? 'All' : c.name}
                  </T>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
        <View style={{ flex: 1 }}>
          <View style={styles.chips}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Sort: ${SORTS.find((s) => s.key === sort)?.label}`}
              onPress={nextSort}
              style={[styles.chip, sort !== 'relevance' ? styles.chipOn : null]}
            >
              <Icon
                as={ArrowUpDown}
                size={15}
                color={sort !== 'relevance' ? colors.deep : colors.ink}
              />
              <T
                size={13}
                weight={sort !== 'relevance' ? 'semibold' : 'medium'}
                color={sort !== 'relevance' ? colors.deep : colors.ink}
              >
                {SORTS.find((s) => s.key === sort)?.label}
              </T>
              <Icon
                as={ChevronDown}
                size={14}
                color={sort !== 'relevance' ? colors.deep : colors.ink}
              />
            </Pressable>
          </View>
          {catalog.isLoading ? (
            <View style={[styles.gridPad, { flexDirection: 'row', gap: 10 }]}>
              <Skeleton style={{ flex: 1, height: 240 }} />
              <Skeleton style={{ flex: 1, height: 240 }} />
            </View>
          ) : products.length === 0 ? (
            <StateView
              icon={Sun}
              title={catalog.isError ? "Couldn't load products" : 'Nothing here for this date'}
              body={
                catalog.isError ? 'Please try again.' : 'Try another category or delivery date.'
              }
              action={
                catalog.isError
                  ? { label: 'Try again', onPress: () => void catalog.refetch() }
                  : undefined
              }
            />
          ) : (
            <FlatList
              data={products}
              keyExtractor={(p) => p.productId}
              numColumns={2}
              columnWrapperStyle={{ gap: 10 }}
              contentContainerStyle={[styles.gridPad, { rowGap: 18, paddingBottom: 100 }]}
              renderItem={({ item }) => <ProductCard product={item} deliveryText={deliveryText} />}
              testID="category-grid"
            />
          )}
        </View>
      </View>
      <CartBar subtitle={delivery.headline} bottom={insets.bottom + 12} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  fill: { width: '100%', height: '100%' },
  rail: { width: 84, flexGrow: 0, backgroundColor: colors.surface },
  railItem: { alignItems: 'center', paddingVertical: 12, paddingHorizontal: 4, gap: 6 },
  railOn: { backgroundColor: colors.white },
  railBar: {
    position: 'absolute',
    right: 0,
    top: 8,
    bottom: 8,
    width: 3,
    borderTopLeftRadius: 3,
    borderBottomLeftRadius: 3,
    backgroundColor: colors.orange,
  },
  railImg: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.tint,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  railCut: { width: 44, height: 44 },
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingVertical: 12 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.pure,
  },
  chipOn: { backgroundColor: colors.tint, borderColor: 'rgba(249,128,41,0.35)' },
  gridPad: { paddingHorizontal: 12 },
});
