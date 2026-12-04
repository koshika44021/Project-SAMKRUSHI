import AsyncStorage from '@react-native-async-storage/async-storage';
import { ORDER_NOTIFICATION_CHANNEL } from '@samkrushi/shared';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router, useSegments } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { useSession } from '@/features/data/auth';
import { registeredPushToken, registerPushToken, revokePushToken } from './push-token';
import { notificationTarget } from './routing';

/**
 * Order update notifications (ADR-0017, decisions 50 and 52): Android
 * channel "orders", the permission prompt once at first launch, the device
 * token registered while signed in (and again when it changes), revoked when
 * permission is withdrawn or on logout, and a tap opens the order.
 */
const PERMISSION_ASKED_KEY = 'samkrushi.push-permission-asked.v1';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

async function setUpOnce(): Promise<void> {
  // Android 13+ shows the prompt only once a channel exists.
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(ORDER_NOTIFICATION_CHANNEL, {
      name: 'Order updates',
      description: 'Confirmation, delivery and refund updates for your orders.',
      importance: AndroidImportance.HIGH,
    });
  }
  if (await AsyncStorage.getItem(PERMISSION_ASKED_KEY)) return;
  await AsyncStorage.setItem(PERMISSION_ASKED_KEY, '1');
  // Android 13+ reports "denied" (not "undetermined") until the app first asks.
  const current = await Notifications.getPermissionsAsync();
  if (current.status !== 'granted' && current.canAskAgain) {
    await Notifications.requestPermissionsAsync();
  }
}

/**
 * Expo push token, or null when push is not available: a build without an
 * EAS project id (local development) or without FCM credentials, or an
 * emulator without Google Play services.
 */
async function expoPushToken(): Promise<string | null> {
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)
    ?.eas?.projectId;
  if (!projectId) return null;
  try {
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch {
    return null;
  }
}

async function syncPush(accessToken: string, force: boolean): Promise<void> {
  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') {
    await revokePushToken(accessToken, 'permission_revoked');
    return;
  }
  if (!force && (await registeredPushToken())) return;
  const pushToken = await expoPushToken();
  if (pushToken) await registerPushToken(pushToken, accessToken);
}

/** Mounted once in the root layout, next to the navigator. */
export function usePushNotifications(): void {
  const { session, loading } = useSession();
  const userId = session?.user.id ?? null;
  const accessToken = useRef<string | null>(null);

  useEffect(() => {
    accessToken.current = session?.access_token ?? null;
  }, [session]);

  useEffect(() => {
    void setUpOnce().catch(() => undefined);
  }, []);

  // Register for each signed-in account (a token moves to the latest account).
  useEffect(() => {
    if (userId && accessToken.current)
      void syncPush(accessToken.current, true).catch(() => undefined);
  }, [userId]);

  useEffect(() => {
    const tokenChanged = Notifications.addPushTokenListener(() => {
      if (accessToken.current) void syncPush(accessToken.current, true).catch(() => undefined);
    });
    // Permission can be changed in system settings while the app is away.
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active' && accessToken.current)
        void syncPush(accessToken.current, false).catch(() => undefined);
    });
    return () => {
      tokenChanged.remove();
      foreground.remove();
    };
  }, []);

  // A tapped notification opens its order once the session is restored and
  // the start-up screen has handed over (it replaces whatever is on top).
  const response = Notifications.useLastNotificationResponse();
  const segments = useSegments();
  const started = segments.length > 0;
  useEffect(() => {
    if (!response || loading || !started) return;
    const target = notificationTarget(response.notification.request.content.data, Boolean(userId));
    void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    if (target) router.push(target);
  }, [response, loading, started, userId]);
}
