import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CatalogProduct } from '@samkrushi/shared';
import { router } from 'expo-router';
import { ArrowLeft, ChevronDown, History, Search as SearchIcon, X } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CartBar, CategoryTile, Field, SectionHeader, StateView } from '@/components/blocks';
import { defaultSku, ProductCard } from '@/components/product-card';
import { Icon, T } from '@/components/ui';
import { useCatalog, useCategories } from '@/features/data/queries';
import { useDebouncedValue } from '@/features/data/use-debounced-value';
import { useDelivery } from '@/features/data/use-delivery';
import { colors, radius } from '@/theme/tokens';

const RECENT_KEY = 'samkrushi.recent-searches.v1';
const MAX_RECENT = 6;

const SORTS = [
  { key: 'relevance', label: 'Sort' },
  { key: 'price-asc', label: 'Price: low to high' },
  { key: 'price-desc', label: 'Price: high to low' },
] as const;
type SortKey = (typeof SORTS)[number]['key'];
const price = (p: CatalogProduct) => defaultSku(p)?.pricePaise ?? 0;

/**
 * Search (ANDROID §4.5; design m2-app 07, compact). Matching happens on the
 * server (`get-catalog?q=`); input is debounced and query keys include the
 * text, so a stale response never replaces a newer one. Results are product
 * cards that add to the selected pack.
 */
export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cardWidth = (width - 24 - 8) / 2;
  const delivery = useDelivery();
  const categories = useCategories();
  const [text, setText] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const [sort, setSort] = useState<SortKey>('relevance');
  const q = useDebouncedValue(text.trim(), 300);

  useEffect(() => {
    void AsyncStorage.getItem(RECENT_KEY)
      .then((raw) => {
        const parsed: unknown = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed))
          setRecent(parsed.filter((v): v is string => typeof v === 'string').slice(0, MAX_RECENT));
      })
      .catch(() => undefined);
  }, []);

  const remember = (value: string) => {
    const next = [value, ...recent.filter((r) => r.toLowerCase() !== value.toLowerCase())].slice(
      0,
      MAX_RECENT,
    );
    setRecent(next);
    void AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next));
  };

  const results = useCatalog(
    q.length >= 2 && delivery.date
      ? { businessDate: delivery.date, zoneId: delivery.context?.zoneId, q, pageSize: 30 }
      : null,
  );
  const items = useMemo(() => {
    const list = q.length >= 2 ? [...(results.data?.products ?? [])] : [];
    if (sort === 'price-asc') list.sort((a, b) => price(a) - price(b));
    if (sort === 'price-desc') list.sort((a, b) => price(b) - price(a));
    return list;
  }, [q, results.data, sort]);
  const leaves = [
    ...(categories.data?.groups.flatMap((g) => g.children) ?? []),
    ...(categories.data?.ungrouped ?? []),
  ];
  const nextSort = () => {
    const i = SORTS.findIndex((s) => s.key === sort);
    setSort(SORTS[(i + 1) % SORTS.length]?.key ?? 'relevance');
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 4 }]}>
      <View style={styles.head}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          hitSlop={10}
        >
          <Icon as={ArrowLeft} size={21} />
        </Pressable>
        <Field
          compact
          autoFocus
          value={text}
          onChangeText={setText}
          placeholder="Search for fruits and vegetables"
          returnKeyType="search"
          onSubmitEditing={() => text.trim().length >= 2 && remember(text.trim())}
          containerStyle={{ flex: 1 }}
          style={{ fontSize: 13 }}
          accessibilityLabel="Search products"
          leading={<Icon as={SearchIcon} size={17} />}
          testID="search-input"
          trailing={
            results.isFetching && q ? (
              <ActivityIndicator color={colors.deep} />
            ) : text ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                onPress={() => setText('')}
                hitSlop={10}
              >
                <Icon as={X} size={16} color={colors.ink2} />
              </Pressable>
            ) : null
          }
        />
      </View>

      {q.length >= 2 ? (
        results.isError && !results.data ? (
          <StateView
            icon={SearchIcon}
            title="Search isn't available right now"
            body="Check your connection and try again."
            action={{ label: 'Try again', onPress: () => void results.refetch() }}
          />
        ) : items.length === 0 && !results.isFetching ? (
          <StateView
            icon={SearchIcon}
            title={`No results for “${q}”`}
            body="Try another name, like tomato or banana."
          />
        ) : (
          <>
            <View style={styles.count}>
              <T size={12} color={colors.ink2} testID="search-count">
                {`${items.length} ${items.length === 1 ? 'result' : 'results'} for “${q}”`}
              </T>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Sort: ${SORTS.find((s) => s.key === sort)?.label}`}
                onPress={nextSort}
                style={[styles.sort, sort !== 'relevance' ? styles.sortOn : null]}
                testID="search-sort"
              >
                <T
                  size={11.5}
                  weight={sort !== 'relevance' ? 'semibold' : 'medium'}
                  color={sort !== 'relevance' ? colors.deep : colors.ink}
                >
                  {SORTS.find((s) => s.key === sort)?.label}
                </T>
                <Icon
                  as={ChevronDown}
                  size={13}
                  color={sort !== 'relevance' ? colors.deep : colors.ink}
                />
              </Pressable>
            </View>
            <FlatList
              data={items}
              keyExtractor={(p) => p.productId}
              numColumns={2}
              keyboardShouldPersistTaps="handled"
              columnWrapperStyle={{ gap: 8 }}
              contentContainerStyle={{
                paddingHorizontal: 12,
                paddingTop: 4,
                rowGap: 12,
                paddingBottom: 90 + insets.bottom,
              }}
              testID="search-results"
              renderItem={({ item }) => (
                <ProductCard product={item} width={cardWidth} onOpen={() => remember(q)} />
              )}
            />
          </>
        )
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled">
          <View style={{ paddingHorizontal: 12 }}>
            {recent.length ? (
              <View style={{ paddingTop: 8 }}>
                <SectionHeader title="Recent searches" />
                <View style={styles.chips}>
                  {recent.map((r) => (
                    <Pressable
                      key={r}
                      accessibilityRole="button"
                      onPress={() => setText(r)}
                      style={styles.chip}
                    >
                      <Icon as={History} size={14} color={colors.ink2} />
                      <T size={12.5} weight="medium">
                        {r}
                      </T>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
            {leaves.length ? (
              <View style={{ paddingTop: 16 }}>
                <SectionHeader title="Browse categories" />
                <View style={styles.grid}>
                  {leaves.slice(0, 8).map((c) => (
                    <View key={c.id} style={{ width: '25%', paddingHorizontal: 4 }}>
                      <CategoryTile
                        name={c.name}
                        imageKey={c.image_storage_key}
                        onPress={() =>
                          router.push({ pathname: '/category/[code]', params: { code: c.code } })
                        }
                      />
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        </ScrollView>
      )}
      <CartBar bottom={insets.bottom + 10} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  count: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 6,
  },
  sort: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 26,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.pure,
  },
  sortOn: { backgroundColor: colors.tint, borderColor: 'rgba(249,128,41,0.35)' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.pure,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginHorizontal: -4 },
});
