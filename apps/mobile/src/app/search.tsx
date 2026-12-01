import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ArrowLeft, ChevronRight, History, Search as SearchIcon, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CategoryTile, Field, StateView } from '@/components/blocks';
import { Icon, T } from '@/components/ui';
import { useCatalog, useCategories } from '@/features/data/queries';
import { useDebouncedValue } from '@/features/data/use-debounced-value';
import { useDelivery } from '@/features/data/use-delivery';
import { isPhoto, resolveImageUrl } from '@/lib/images';
import { colors, radius } from '@/theme/tokens';

const RECENT_KEY = 'samkrushi.recent-searches.v1';
const MAX_RECENT = 6;

/** Bold the matching part of a name (case-insensitive). */
function Highlight({ text, query }: { text: string; query: string }) {
  const i = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (i < 0)
    return (
      <T size={15} weight="medium">
        {text}
      </T>
    );
  return (
    <T size={15} weight="medium" numberOfLines={1}>
      {text.slice(0, i)}
      <T size={15} weight="bold">
        {text.slice(i, i + query.length)}
      </T>
      {text.slice(i + query.length)}
    </T>
  );
}

/**
 * Search (ANDROID §4.5, design 10). Matching happens on the server
 * (`get-catalog?q=`); input is debounced and query keys include the text, so
 * a stale response never replaces a newer one.
 */
export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const delivery = useDelivery();
  const categories = useCategories();
  const [text, setText] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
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
  const items = q.length >= 2 ? (results.data?.products ?? []) : [];
  const leaves = [
    ...(categories.data?.groups.flatMap((g) => g.children) ?? []),
    ...(categories.data?.ungrouped ?? []),
  ];

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <View style={styles.head}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          hitSlop={10}
        >
          <Icon as={ArrowLeft} size={24} />
        </Pressable>
        <Field
          autoFocus
          value={text}
          onChangeText={setText}
          placeholder="Search for fruits and vegetables"
          returnKeyType="search"
          onSubmitEditing={() => text.trim().length >= 2 && remember(text.trim())}
          containerStyle={{ flex: 1 }}
          accessibilityLabel="Search products"
          leading={<Icon as={SearchIcon} size={20} />}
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
                <Icon as={X} size={20} color={colors.ink2} />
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
          <FlatList
            data={items}
            keyExtractor={(p) => p.productId}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 16 }}
            testID="search-results"
            renderItem={({ item }) => {
              const url = resolveImageUrl(item.images[0]?.url);
              return (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    remember(q);
                    router.push({ pathname: '/product/[id]', params: { id: item.productId } });
                  }}
                  style={styles.result}
                >
                  <View style={styles.thumb}>
                    {url ? (
                      <Image
                        source={{ uri: url }}
                        style={isPhoto(url) ? styles.fill : styles.cut}
                        contentFit={isPhoto(url) ? 'cover' : 'contain'}
                      />
                    ) : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Highlight text={item.name} query={q} />
                    <T size={13} color={colors.ink2}>
                      in {item.category.name}
                    </T>
                  </View>
                  <Icon as={ChevronRight} size={18} color={colors.ink2} />
                </Pressable>
              );
            }}
          />
        )
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled">
          <View style={{ paddingHorizontal: 16 }}>
            {recent.length ? (
              <>
                <T size={18} weight="bold" style={{ marginTop: 10, marginBottom: 12 }}>
                  Recent searches
                </T>
                <View style={styles.chips}>
                  {recent.map((r) => (
                    <Pressable
                      key={r}
                      accessibilityRole="button"
                      onPress={() => setText(r)}
                      style={styles.chip}
                    >
                      <Icon as={History} size={16} color={colors.ink2} />
                      <T size={14} weight="medium">
                        {r}
                      </T>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}
            {leaves.length ? (
              <>
                <T size={18} weight="bold" style={{ marginTop: 24, marginBottom: 12 }}>
                  Browse categories
                </T>
                <View style={styles.grid}>
                  {leaves.slice(0, 8).map((c) => (
                    <View key={c.id} style={{ width: '25%', paddingHorizontal: 5 }}>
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
              </>
            ) : null}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  thumb: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.tint,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cut: { width: 36, height: 36 },
  fill: { width: '100%', height: '100%' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.pure,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, marginHorizontal: -5 },
});
