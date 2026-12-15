import {
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
  useFonts,
} from '@expo-google-fonts/poppins';
import NetInfo from '@react-native-community/netinfo';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { WifiOff } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, T } from '@/components/ui';
import { useCustomerCacheGuard } from '@/features/data/auth';
import { createQueryClient } from '@/features/data/query-client';
import { useSelectedPackGuard } from '@/features/data/use-packs';
import { usePushNotifications } from '@/features/notifications/push';
import { useCartStore } from '@/store/cart-store';
import { useCheckoutStore } from '@/store/checkout-store';
import { useLocationStore } from '@/store/location-store';
import { colors } from '@/theme/tokens';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function CacheGuard() {
  useCustomerCacheGuard();
  return null;
}

function PushNotifications() {
  usePushNotifications();
  return null;
}

function PackGuard() {
  useSelectedPackGuard();
  return null;
}

/** Thin dark strip while offline: cached data is stale and read-only (ANDROID §5.4). */
function OfflineStrip() {
  const insets = useSafeAreaInsets();
  const [offline, setOffline] = useState(false);
  useEffect(() => NetInfo.addEventListener((state) => setOffline(state.isConnected === false)), []);
  if (!offline) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        position: 'absolute',
        top: insets.top,
        left: 0,
        right: 0,
        zIndex: 100,
        backgroundColor: colors.ink,
        paddingVertical: 6,
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 8,
      }}
    >
      <Icon as={WifiOff} size={14} color={colors.orange} />
      <T size={12} weight="medium" color={colors.pure}>
        You&apos;re offline. Showing saved information.
      </T>
    </View>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(createQueryClient);
  const [fontsLoaded, fontError] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
  });

  // Restore the local cart and delivery context (ANDROID §4.1).
  useEffect(() => {
    void useCartStore.getState().hydrate();
    void useLocationStore.getState().hydrate();
    // Pending checkout recovery record (master §13.3).
    void useCheckoutStore.getState().hydrate();
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) void SplashScreen.hideAsync().catch(() => undefined);
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.white },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="index" options={{ animation: 'fade' }} />
          <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        </Stack>
        <OfflineStrip />
        <CacheGuard />
        <PackGuard />
        <PushNotifications />
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
