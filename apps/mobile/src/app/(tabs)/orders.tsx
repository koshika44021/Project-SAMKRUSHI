import { router } from 'expo-router';
import { ReceiptIndianRupee } from 'lucide-react-native';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StateView } from '@/components/blocks';
import { T } from '@/components/ui';
import { colors } from '@/theme/tokens';

/**
 * Orders tab. Checkout arrives in master Phase 6 and order history in Phase 8
 * (designs 18–19); until then there is nothing to list.
 */
export default function OrdersScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.white, paddingTop: insets.top }}>
      <T
        size={28}
        weight="bold"
        style={{ paddingHorizontal: 16, paddingTop: 14 }}
        accessibilityRole="header"
      >
        My orders
      </T>
      <StateView
        icon={ReceiptIndianRupee}
        title="No orders yet"
        body="Your orders will appear here once you place one."
        action={{ label: 'Start shopping', onPress: () => router.navigate('/(tabs)') }}
      />
    </View>
  );
}
