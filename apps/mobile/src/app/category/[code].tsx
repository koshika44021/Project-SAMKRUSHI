import { router, useLocalSearchParams } from 'expo-router';
import { ChevronDown, Package, Search, Sun } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CartBar, Skeleton, StateView } from '@/components/blocks';
import { PackChooserSheet } from '@/components/packs';
import { ProductCard } from '@/components/product-card';
import { AppBar, Icon, RoundButton, T } from '@/components/ui';
import { useCatalog, useCategories } from '@/features/data/queries';
import { useDelivery } from '@/features/data/use-delivery';
import { usePackSummaries } from '@/features/data/use-packs';
import { colors } from '@/theme/tokens';

/**
 * Category listing (ANDROID §4.4; design m2-app 08, compact): the pack items
 * go into, with Change, and a two-column grid. Adds go to the selected pack.
 */
export default function CategoryScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cardWidth = (width - 24 - 8) / 2;
  const { code } = useLocalSearchParams<{ code: string }>();
  const categories = useCategories();
  const delivery = useDelivery();
  const { selected, summary, name } = usePackSummaries();
  const [chooserOpen, setChooserOpen] = useState(false);
  const current = categories.data?.byCode.get(code);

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
  const products = catalog.data?.products ?? [];
  const items = summary(selected).items;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <AppBar
        compact
        title={current?.name ?? 'Products'}
        subtitle={
          catalog.data
            ? `${catalog.data.pagination?.totalItems ?? products.length} items`
            : undefined
        }
        onBack={() => router.back()}
        right={
          <RoundButton
            icon={Search}
            label="Search"
            onPress={() => router.push('/search')}
            size={34}
          />
        }
      />
      <View style={styles.strip} testID="listing-pack">
        <Icon as={Package} size={15} color={colors.deep} strokeWidth={2.2} />
        <T size={12} weight="semibold" color={colors.deep} style={{ flex: 1 }} numberOfLines={1}>
          {`Adding to your ${name(selected)} · ${items} ${items === 1 ? 'item' : 'items'}`}
        </T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change pack"
          hitSlop={8}
          onPress={() => setChooserOpen(true)}
          style={styles.change}
          testID="listing-change-pack"
        >
          <T size={12} weight="semibold" color={colors.deep}>
            Change
          </T>
          <Icon as={ChevronDown} size={13} color={colors.deep} strokeWidth={2.4} />
        </Pressable>
      </View>
      {catalog.isLoading ? (
        <View style={[styles.gridPad, { flexDirection: 'row', gap: 8, paddingTop: 10 }]}>
          <Skeleton style={{ flex: 1, height: 210 }} />
          <Skeleton style={{ flex: 1, height: 210 }} />
        </View>
      ) : products.length === 0 ? (
        <StateView
          icon={Sun}
          title={catalog.isError ? "Couldn't load products" : 'Nothing here for this date'}
          body={catalog.isError ? 'Please try again.' : 'Try another category or delivery date.'}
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
          columnWrapperStyle={{ gap: 8 }}
          contentContainerStyle={[
            styles.gridPad,
            { rowGap: 12, paddingTop: 10, paddingBottom: 90 + insets.bottom },
          ]}
          renderItem={({ item }) => <ProductCard product={item} width={cardWidth} />}
          testID="category-grid"
        />
      )}
      <CartBar bottom={insets.bottom + 10} />
      <PackChooserSheet visible={chooserOpen} onClose={() => setChooserOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  strip: {
    height: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    backgroundColor: colors.tint,
  },
  change: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  gridPad: { paddingHorizontal: 12 },
});
