import { isVersionSupported } from '@samkrushi/shared';
import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { RefreshCw, WifiOff } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Logo, StateView } from '@/components/blocks';
import { T } from '@/components/ui';
import { useAppConfig } from '@/features/data/queries';
import { ApiClientError } from '@/lib/api';
import { useCartStore } from '@/store/cart-store';
import { useLocationStore } from '@/store/location-store';
import { FocusStatusBar } from '@/components/focus-status-bar';
import { colors, gradients } from '@/theme/tokens';

const MIN_SPLASH_MS = 900;

/**
 * Splash and start-up (ANDROID §4.1, design 01): restores cart and delivery
 * context, loads the public app config, enforces the minimum app version,
 * then goes to Home (saved serviceable PIN) or the PIN check. Guests are
 * never forced to sign in.
 */
export default function Splash() {
  const config = useAppConfig();
  const cartReady = useCartStore((s) => s.hydrated);
  const locationReady = useLocationStore((s) => s.hydrated);
  const context = useLocationStore((s) => s.context);
  const [minElapsed, setMinElapsed] = useState(false);
  const version = Constants.expoConfig?.version ?? '0.0.0';
  const minimum = config.data?.config.minSupportedVersion.android ?? null;
  const outdated = Boolean(config.data) && !isVersionSupported(version, minimum);

  useEffect(() => {
    const t = setTimeout(() => setMinElapsed(true), MIN_SPLASH_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!minElapsed || !cartReady || !locationReady || !config.data || outdated) return;
    router.replace(context ? '/(tabs)' : '/pin');
  }, [minElapsed, cartReady, locationReady, config.data, outdated, context]);

  if (outdated) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.white }}>
        <StateView
          icon={RefreshCw}
          title="Update required"
          body="This version of the app is no longer supported. Please update from the Play Store to continue."
        />
      </View>
    );
  }

  if (config.isError && !config.data) {
    const offline = config.error instanceof ApiClientError && config.error.code === 'NETWORK_ERROR';
    return (
      <View style={{ flex: 1, backgroundColor: colors.white }}>
        <StateView
          icon={WifiOff}
          title={offline ? 'No internet connection' : 'Something went wrong'}
          body={
            offline
              ? 'Check your Wi-Fi or mobile data and try again. Your cart is saved.'
              : 'We could not reach SAMKRUSHI. Please try again.'
          }
          action={{ label: 'Try again', onPress: () => void config.refetch() }}
        />
      </View>
    );
  }

  return (
    <LinearGradient colors={gradients.splash} style={styles.fill} testID="splash">
      <FocusStatusBar style="light" />
      <View style={[styles.circle, { width: 560, height: 560, borderRadius: 280 }]} />
      <View style={[styles.circle, { width: 420, height: 420, borderRadius: 210 }]} />
      <Logo variant="white" width={250} />
      <T size={15} weight="medium" color={colors.pure} style={{ marginTop: 18 }}>
        Farm fresh, every morning
      </T>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  circle: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
});
