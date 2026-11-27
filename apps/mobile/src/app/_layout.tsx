import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createQueryClient } from '@/features/data/query-client';
import { useCartStore } from '@/store/cart-store';
import { useLocationStore } from '@/store/location-store';

export default function RootLayout() {
  const [queryClient] = useState(createQueryClient);
  // Restore the local cart and delivery context (ANDROID §4.1).
  useEffect(() => {
    void useCartStore.getState().hydrate();
    void useLocationStore.getState().hydrate();
  }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <StatusBar style="auto" />
        <Stack screenOptions={{ headerShown: false }} />
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
