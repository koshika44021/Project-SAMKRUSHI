import { Tabs } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import {
  House,
  LayoutGrid,
  type LucideIcon,
  ReceiptIndianRupee,
  User,
  Users,
} from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CartBar } from '@/components/blocks';
import { Icon, T } from '@/components/ui';
import { colors } from '@/theme/tokens';

const TABS: Record<string, { label: string; icon: LucideIcon }> = {
  index: { label: 'Home', icon: House },
  categories: { label: 'Categories', icon: LayoutGrid },
  orders: { label: 'Orders', icon: ReceiptIndianRupee },
  family: { label: 'Family', icon: Users },
  account: { label: 'Account', icon: User },
};
const CART_BAR_TABS = new Set(['index', 'categories']);

/** Bottom nav (mockups `.nav`): active tab in a tint-2 bubble; cart bar floats above it. */
function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const current = state.routes[state.index]?.name ?? '';
  // m2 density (decision 86): a 56 px bar above the system inset.
  const navHeight = 56 + Math.max(insets.bottom, 6) - 6;
  return (
    <View>
      {CART_BAR_TABS.has(current) ? <CartBar bottom={navHeight + 8} /> : null}
      <View style={[styles.nav, { paddingBottom: Math.max(insets.bottom, 6), height: navHeight }]}>
        {state.routes.map((route, index) => {
          const tab = TABS[route.name];
          if (!tab) return null;
          const focused = state.index === index;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={tab.label}
              onPress={() => {
                const event = emitter.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              }}
              style={styles.item}
              testID={`tab-${route.name}`}
            >
              <View style={[styles.bubble, focused ? styles.bubbleOn : null]}>
                <Icon
                  as={tab.icon}
                  size={20}
                  color={focused ? colors.deep : colors.ink2}
                  strokeWidth={focused ? 2.1 : 1.8}
                />
              </View>
              <T
                size={10.5}
                weight={focused ? 'semibold' : 'medium'}
                color={focused ? colors.ink : colors.ink2}
                numberOfLines={1}
              >
                {tab.label}
              </T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.white } }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="categories" />
      <Tabs.Screen name="orders" />
      <Tabs.Screen name="family" />
      <Tabs.Screen name="account" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  nav: {
    flexDirection: 'row',
    backgroundColor: colors.pure,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 4,
    paddingHorizontal: 6,
  },
  item: { flex: 1, alignItems: 'center', gap: 1 },
  bubble: {
    width: 48,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubbleOn: { backgroundColor: colors.tint2 },
});
