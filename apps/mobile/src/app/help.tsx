import { router } from 'expo-router';
import { Clock, Headphones, Mail, Phone } from 'lucide-react-native';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppBar, Card, IconBox, T } from '@/components/ui';
import { useAppConfig } from '@/features/data/queries';
import { colors } from '@/theme/tokens';

/**
 * Help & support (contacts only). Support tickets arrive with master Phase 8;
 * contacts come from the server config (DEV placeholders until approved).
 */
export default function HelpScreen() {
  const insets = useSafeAreaInsets();
  const config = useAppConfig();
  const support = config.data?.config.support;
  const rows = [
    { icon: Phone, label: 'Phone', value: support?.phone },
    { icon: Mail, label: 'Email', value: support?.email },
    { icon: Clock, label: 'Hours', value: support?.hours },
  ].filter((r) => r.value);
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface, paddingTop: insets.top }}>
      <AppBar title="Help & support" onBack={() => router.back()} line />
      <ScrollView contentContainerStyle={{ padding: 12, gap: 12 }}>
        <Card style={{ padding: 16, flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <IconBox icon={Headphones} size={44} />
          <T size={14} style={{ flex: 1, lineHeight: 20 }}>
            Need help with the app or a delivery? Contact us using the details below.
          </T>
        </Card>
        {rows.length ? (
          <Card>
            {rows.map((r, i) => (
              <View
                key={r.label}
                style={{
                  flexDirection: 'row',
                  gap: 14,
                  alignItems: 'center',
                  padding: 16,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: colors.line,
                }}
              >
                <IconBox icon={r.icon} />
                <View style={{ flex: 1 }}>
                  <T size={12} color={colors.ink2}>
                    {r.label}
                  </T>
                  <T size={15} weight="medium">
                    {r.value}
                  </T>
                </View>
              </View>
            ))}
          </Card>
        ) : (
          <T color={colors.ink2} style={{ padding: 8 }}>
            Support contact details will be available soon.
          </T>
        )}
      </ScrollView>
    </View>
  );
}
