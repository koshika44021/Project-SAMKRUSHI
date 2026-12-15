import type { CatalogProduct } from '@samkrushi/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ChevronDown, Search, Sun, User } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BannerCard,
  CategoryTile,
  Dots,
  SectionHeader,
  Skeleton,
  StateView,
} from '@/components/blocks';
import { FocusStatusBar } from '@/components/focus-status-bar';
import { FillPackSheet, PackSelector, PackStrip } from '@/components/packs';
import { PendingCheckoutBanner } from '@/components/pending-checkout-banner';
import { ProductCard } from '@/components/product-card';
import { SlotSheet } from '@/components/slot-sheet';
import { Icon, T } from '@/components/ui';
import { useSession } from '@/features/data/auth';
import { useAddresses, useCatalog, useCategories } from '@/features/data/queries';
import { useDelivery } from '@/features/data/use-delivery';
import { ApiClientError } from '@/lib/api';
import { productImageUrl } from '@/lib/images';
import { useCartStore } from '@/store/cart-store';
import { colors, gradients, shadow } from '@/theme/tokens';

const basket = require('../../../assets/images/photos/hero-basket.jpg') as number;

/**
 * Home (ANDROID §4.3; design m2-app 05): the pack selector under the search
 * bar, the pack strip with the family meter and "Fill my pack", then the
 * shop. Items added anywhere go into the selected pack (ADR-0021 §3).
 * Everything shown comes from the backend.
 */
export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const delivery = useDelivery();
  const { session } = useSession();
  const addresses = useAddresses(Boolean(session));
  const categories = useCategories();
  const selected = useCartStore((s) => s.cart.selected);
  const [tab, setTab] = useState<string>('all');
  const [slotOpen, setSlotOpen] = useState(false);
  const [fillOpen, setFillOpen] = useState(false);
  const [bannerIndex, setBannerIndex] = useState(0);
  // Once the search block sticks to the top, it needs a status-bar spacer.
  const [headerHeight, setHeaderHeight] = useState(0);
  const [stuck, setStuck] = useState(false);

  const catalog = useCatalog(
    delivery.date
      ? {
          businessDate: delivery.date,
          zoneId: delivery.context?.zoneId,
          categoryCode: tab === 'all' ? undefined : tab,
          pageSize: 100,
        }
      : null,
  );
  const products = useMemo(() => catalog.data?.products ?? [], [catalog.data]);

  const tree = categories.data;
  const tabs = useMemo(
    () => [
      { code: 'all', name: 'All', imageKey: null as string | null },
      ...(tree?.groups.map((g) => ({
        code: g.group.code,
        name: g.group.name,
        imageKey: g.group.image_storage_key,
      })) ?? []),
      ...(tree?.groups
        .flatMap((g) => g.children)
        .slice(0, 6)
        .map((c) => ({ code: c.code, name: c.name, imageKey: c.image_storage_key })) ?? []),
    ],
    [tree],
  );
  const leafCategories = useMemo(
    () => [...(tree?.groups.flatMap((g) => g.children) ?? []), ...(tree?.ungrouped ?? [])],
    [tree],
  );
  const rails = useMemo(() => {
    if (!tree) return [] as { code: string; title: string; items: CatalogProduct[] }[];
    return tree.groups
      .map((g) => ({
        code: g.group.code,
        title: g.group.name,
        items: products.filter((p) => p.category.groupCode === g.group.code).slice(0, 12),
      }))
      .filter((r) => r.items.length > 0);
  }, [tree, products]);
  const banners = delivery.config.data?.config.homeBanners ?? [];
  const heroBanners = banners.filter((b) => b.style === 'hero');
  const storyBanners = banners.filter((b) => b.style === 'story');
  const defaultAddress = addresses.data?.find((a) => a.isDefault);
  const bannerWidth = Math.min(286, width - 48);
  const cardWidth = (width - 24 - 8) / 2;

  const addressLine = defaultAddress
    ? {
        label: defaultAddress.label.toUpperCase(),
        text: `${defaultAddress.line1}, ${defaultAddress.locality}`,
      }
    : { label: delivery.context?.pin ?? '', text: delivery.context?.zoneName ?? '' };

  return (
    <View style={styles.screen}>
      <FocusStatusBar style={stuck ? 'dark' : 'light'} />
      <View style={{ height: insets.top, backgroundColor: stuck ? colors.white : colors.orange }} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 110 }}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const next = headerHeight > 0 && e.nativeEvent.contentOffset.y > headerHeight - 12;
          if (next !== stuck) setStuck(next);
        }}
        refreshControl={
          <RefreshControl
            refreshing={catalog.isRefetching}
            onRefresh={() => {
              void catalog.refetch();
              void categories.refetch();
              void delivery.slots.refetch();
            }}
            tintColor={colors.pure}
          />
        }
        stickyHeaderIndices={[1]}
      >
        {/* Orange header */}
        <LinearGradient
          colors={gradients.header}
          locations={[0, 0.7, 1]}
          style={[styles.head, { paddingTop: 4 }]}
          onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
        >
          <View style={styles.headTop}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Delivery ${delivery.headline ?? ''}. Change slot`}
              onPress={() => setSlotOpen(true)}
              style={{ flex: 1 }}
              testID="home-delivery"
            >
              <View style={styles.row4}>
                <Icon as={Sun} size={13} color={colors.pure} strokeWidth={2.2} />
                <T size={11} weight="medium" color="rgba(255,255,255,0.92)">
                  Delivery
                </T>
              </View>
              <T
                size={20}
                weight="bold"
                color={colors.pure}
                style={{ letterSpacing: -0.3, lineHeight: 26 }}
              >
                {delivery.headline ?? 'Choose a delivery date'}
              </T>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Account"
              onPress={() => router.push('/(tabs)/account')}
              style={styles.avatar}
            >
              <Icon as={User} size={18} />
            </Pressable>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change delivery location"
            onPress={() => router.push('/pin')}
            style={styles.row4}
          >
            <T
              size={12}
              weight="medium"
              color={colors.pure}
              numberOfLines={1}
              style={{ flexShrink: 1 }}
            >
              <T size={12} weight="bold" color={colors.pure}>
                {addressLine.label}
              </T>
              {addressLine.text ? ` – ${addressLine.text}` : ''}
            </T>
            <Icon as={ChevronDown} size={15} color={colors.pure} strokeWidth={2.4} />
          </Pressable>
        </LinearGradient>

        {/* White sheet: search and the pack selector (sticky; square once stuck) */}
        <View style={[styles.sheet, stuck ? styles.sheetStuck : null]}>
          <Pressable
            accessibilityRole="search"
            accessibilityLabel="Search products"
            onPress={() => router.push('/search')}
            style={styles.search}
            testID="home-search"
          >
            <Icon as={Search} size={18} />
            <T size={13} color={colors.ink2}>
              Search for fruits and vegetables
            </T>
          </Pressable>
          <PackSelector />
          <View style={{ height: 8 }} />
        </View>

        <View style={{ backgroundColor: colors.white }}>
          <PackStrip onFill={() => setFillOpen(true)} />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabs}
          >
            {tabs.map((t) => {
              const on = t.code === tab;
              const url = productImageUrl(t.imageKey);
              return (
                <Pressable
                  key={t.code}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  onPress={() => setTab(t.code)}
                  style={styles.tab}
                  testID={`home-tab-${t.code}`}
                >
                  {on ? (
                    <LinearGradient
                      colors={gradients.tabOn}
                      style={[
                        StyleSheet.absoluteFill,
                        { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
                      ]}
                    />
                  ) : null}
                  <View style={styles.tabImg}>
                    <Image
                      source={url ? { uri: url } : basket}
                      style={styles.tabPic}
                      contentFit={url ? 'contain' : 'cover'}
                    />
                  </View>
                  <T
                    size={11}
                    weight={on ? 'semibold' : 'medium'}
                    color={on ? colors.ink : colors.ink2}
                    numberOfLines={1}
                  >
                    {t.name}
                  </T>
                  {on ? <View style={styles.tabBar} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={styles.tabsRule} />
        </View>

        <PendingCheckoutBanner />

        {catalog.isError && !catalog.data ? (
          <View style={{ height: 420 }}>
            <StateView
              icon={Sun}
              title={
                catalog.error instanceof ApiClientError && catalog.error.code === 'NETWORK_ERROR'
                  ? 'No internet connection'
                  : 'Something went wrong'
              }
              body="We could not load products. Please try again."
              action={{ label: 'Try again', onPress: () => void catalog.refetch() }}
            />
          </View>
        ) : tab !== 'all' ? (
          <View style={styles.sec}>
            <View style={styles.grid}>
              {catalog.isLoading
                ? [0, 1, 2, 3].map((i) => (
                    <Skeleton key={i} style={{ width: cardWidth, height: 210 }} />
                  ))
                : products.map((p) => (
                    <ProductCard key={p.productId} product={p} width={cardWidth} />
                  ))}
            </View>
            {!catalog.isLoading && products.length === 0 ? (
              <EmptyForDate onChange={() => setSlotOpen(true)} />
            ) : null}
          </View>
        ) : (
          <>
            {heroBanners.length ? (
              <View>
                <FlatList
                  data={heroBanners}
                  keyExtractor={(b) => b.id}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  snapToInterval={bannerWidth + 8}
                  decelerationRate="fast"
                  contentContainerStyle={{ paddingHorizontal: 12, gap: 8, paddingTop: 10 }}
                  onMomentumScrollEnd={(e) =>
                    setBannerIndex(Math.round(e.nativeEvent.contentOffset.x / (bannerWidth + 8)))
                  }
                  renderItem={({ item }) => <BannerCard banner={item} width={bannerWidth} />}
                />
                <Dots count={heroBanners.length} active={bannerIndex} />
              </View>
            ) : null}

            {leafCategories.length ? (
              <View style={styles.sec}>
                <SectionHeader
                  title="Shop by category"
                  action={{ label: 'See all', onPress: () => router.push('/(tabs)/categories') }}
                />
                <View style={styles.cats}>
                  {leafCategories.slice(0, 4).map((c) => (
                    <View key={c.id} style={styles.catCell}>
                      <CategoryTile
                        name={c.name}
                        imageKey={c.image_storage_key}
                        onPress={() =>
                          router.push({ pathname: '/category/[code]', params: { code: c.code } })
                        }
                        testID={`cat-${c.code}`}
                      />
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {catalog.isLoading ? (
              <View style={[styles.sec, { flexDirection: 'row', gap: 8 }]}>
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} style={{ width: 150, height: 210 }} />
                ))}
              </View>
            ) : rails.length === 0 ? (
              <EmptyForDate onChange={() => setSlotOpen(true)} />
            ) : (
              rails.map((rail, i) => (
                <View key={rail.code}>
                  <View style={styles.sec}>
                    <SectionHeader
                      title={rail.title}
                      action={{
                        onPress: () =>
                          router.push({
                            pathname: '/category/[code]',
                            params: { code: rail.code },
                          }),
                      }}
                    />
                    <FlatList
                      data={rail.items}
                      keyExtractor={(p) => p.productId}
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: 8, paddingRight: 12 }}
                      style={{ marginRight: -12 }}
                      renderItem={({ item }) => <ProductCard product={item} width={150} />}
                    />
                  </View>
                  {i === 0 && storyBanners[0] ? (
                    <View style={[styles.sec, { paddingTop: 16 }]}>
                      <BannerCard banner={storyBanners[0]} width={width - 24} />
                    </View>
                  ) : null}
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>
      <SlotSheet visible={slotOpen} onClose={() => setSlotOpen(false)} />
      <FillPackSheet packType={selected} visible={fillOpen} onClose={() => setFillOpen(false)} />
    </View>
  );
}

function EmptyForDate({ onChange }: { onChange: () => void }) {
  return (
    <View style={{ height: 360 }}>
      <StateView
        image={basket}
        title="Nothing available for this date"
        body="Our farmers haven't confirmed produce for this delivery date yet. Try another date."
        action={{ label: 'Change date', onPress: onChange }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  head: { paddingHorizontal: 14, paddingBottom: 20 },
  headTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingTop: 2 },
  row4: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.pure,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    marginTop: -12,
    paddingTop: 10,
  },
  sheetStuck: { borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  search: {
    marginHorizontal: 12,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.pure,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    ...shadow.soft,
  },
  tabs: { gap: 2, paddingHorizontal: 8, paddingTop: 8 },
  tab: { width: 60, alignItems: 'center', gap: 2, paddingTop: 4, paddingBottom: 6 },
  tabImg: {
    width: 30,
    height: 30,
    borderRadius: 15,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabPic: { width: 30, height: 30 },
  tabBar: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 0,
    height: 3,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    backgroundColor: colors.orange,
  },
  tabsRule: { height: 1, backgroundColor: colors.line },
  sec: { paddingHorizontal: 12, paddingTop: 12 },
  cats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginHorizontal: -4 },
  catCell: { width: '25%', paddingHorizontal: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 12 },
});
