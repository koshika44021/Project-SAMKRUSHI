import { router, useLocalSearchParams } from 'expo-router';
import { FileText } from 'lucide-react-native';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StateView } from '@/components/blocks';
import { AppBar } from '@/components/ui';
import { useAppConfig } from '@/features/data/queries';
import { colors } from '@/theme/tokens';

const TITLES: Record<string, string> = {
  terms: 'Terms & Conditions',
  privacy: 'Privacy Policy',
  refund: 'Refunds & cancellations',
  delivery: 'Delivery policy',
};

/**
 * Policy page. Approved policy text is a founder/legal decision (master §12)
 * and is published as web pages in Phase 9; until then this says so plainly.
 */
export default function PolicyScreen() {
  const insets = useSafeAreaInsets();
  const { type = 'terms' } = useLocalSearchParams<{ type: string }>();
  const config = useAppConfig();
  const published = config.data?.policies.find((p) => p.type === type);
  const title = published?.title ?? TITLES[type] ?? 'Policy';
  return (
    <View style={{ flex: 1, backgroundColor: colors.white, paddingTop: insets.top }}>
      <AppBar title={title} onBack={() => router.back()} line />
      <StateView
        icon={FileText}
        title={title}
        body={
          published
            ? `Version ${published.version} is in effect. The full text opens on our website.`
            : 'This policy will be published before launch.'
        }
      />
    </View>
  );
}
