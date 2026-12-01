import { router } from 'expo-router';
import { LayoutGrid, Search } from 'lucide-react-native';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CategoryTile, Skeleton, StateView } from '@/components/blocks';
import { RoundButton, T } from '@/components/ui';
import { type CategoryRow, useCategories } from '@/features/data/queries';
import { colors } from '@/theme/tokens';

/** Categories (design 08): groups with a 4-column grid of their categories. */
export default function CategoriesScreen() {
  const insets = useSafeAreaInsets();
  const categories = useCategories();
  const tree = categories.data;
  const sections: { title: string; items: CategoryRow[] }[] = [
    ...(tree?.groups.map((g) => ({ title: g.group.name, items: g.children })) ?? []),
    ...(tree?.ungrouped.length ? [{ title: 'More', items: tree.ungrouped }] : []),
  ];
  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.head}>
        <T size={28} weight="bold" accessibilityRole="header">
          Categories
        </T>
        <RoundButton
          icon={Search}
          label="Search"
          onPress={() => router.push('/search')}
          size={44}
        />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 110 }}>
        {categories.isLoading ? (
          <View style={styles.grid}>
            {Array.from({ length: 8 }, (_, i) => (
              <View key={i} style={styles.cell}>
                <Skeleton style={{ aspectRatio: 1 }} />
              </View>
            ))}
          </View>
        ) : categories.isError ? (
          <View style={{ height: 420 }}>
            <StateView
              icon={LayoutGrid}
              title="Couldn't load categories"
              body="Please check your connection and try again."
              action={{ label: 'Try again', onPress: () => void categories.refetch() }}
            />
          </View>
        ) : (
          sections.map((section) => (
            <View key={section.title} style={{ paddingTop: 18 }}>
              <T
                size={20}
                weight="bold"
                style={{ paddingHorizontal: 16, marginBottom: 14 }}
                accessibilityRole="header"
              >
                {section.title}
              </T>
              <View style={styles.grid}>
                {section.items.map((c) => (
                  <View key={c.id} style={styles.cell}>
                    <CategoryTile
                      name={c.name}
                      imageKey={c.image_storage_key}
                      onPress={() =>
                        router.push({ pathname: '/category/[code]', params: { code: c.code } })
                      }
                      testID={`category-${c.code}`}
                    />
                  </View>
                ))}
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 11, rowGap: 16 },
  cell: { width: '25%', paddingHorizontal: 5 },
});
