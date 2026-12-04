import AsyncStorage from '@react-native-async-storage/async-storage';
import { registerPushTokenDataSchema, revokePushTokenDataSchema } from '@samkrushi/shared';
import { Platform } from 'react-native';
import { apiPost } from '@/lib/api';

/**
 * The device's push token as registered with SAMKRUSHI (ADR-0017). Kept so it
 * can be revoked on logout and when notification permission is withdrawn.
 * The token is never logged.
 */
export const PUSH_TOKEN_STORAGE_KEY = 'samkrushi.push-token.v1';
const REVOKE_TIMEOUT_MS = 5000;

export async function registeredPushToken(): Promise<string | null> {
  return AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY).catch(() => null);
}

export async function registerPushToken(pushToken: string, accessToken: string): Promise<void> {
  await apiPost(
    'register-push-token',
    registerPushTokenDataSchema,
    { token: pushToken, platform: Platform.OS === 'ios' ? 'ios' : 'android' },
    { token: accessToken },
  );
  await AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, pushToken);
}

/**
 * Stops order updates to this device for the signed-in account. On logout
 * the local record is dropped even if the call fails (the next sign-in moves
 * the token to that account); a failed permission revoke is retried on the
 * next foreground.
 */
export async function revokePushToken(
  accessToken: string,
  reason: 'logout' | 'permission_revoked',
): Promise<void> {
  const pushToken = await registeredPushToken();
  if (!pushToken) return;
  // Never let a slow server hold up logout.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REVOKE_TIMEOUT_MS);
  try {
    await apiPost(
      'revoke-push-token',
      revokePushTokenDataSchema,
      { token: pushToken, reason },
      { token: accessToken, signal: controller.signal },
    );
  } catch {
    if (reason === 'permission_revoked') return;
  } finally {
    clearTimeout(timer);
  }
  await AsyncStorage.removeItem(PUSH_TOKEN_STORAGE_KEY).catch(() => undefined);
}
