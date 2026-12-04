import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiPost } from '@/lib/api';
import { PUSH_TOKEN_STORAGE_KEY, revokePushToken } from './push-token';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/lib/api', () => ({ apiPost: jest.fn() }));

const post = apiPost as jest.MockedFunction<typeof apiPost>;
const TOKEN = 'ExponentPushToken[abcdefghijkl]';

describe('revokePushToken', () => {
  beforeEach(async () => {
    post.mockReset();
    await AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, TOKEN);
  });
  afterEach(() => jest.useRealTimers());

  it('forgets the token on logout even when the server call fails', async () => {
    post.mockRejectedValueOnce(new Error('offline'));
    await revokePushToken('access', 'logout');
    expect(post).toHaveBeenCalledWith(
      'revoke-push-token',
      expect.anything(),
      { token: TOKEN, reason: 'logout' },
      expect.objectContaining({ token: 'access' }),
    );
    expect(await AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('keeps the token for a retry when revoking after permission loss fails', async () => {
    post.mockRejectedValueOnce(new Error('offline'));
    await revokePushToken('access', 'permission_revoked');
    expect(await AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY)).toBe(TOKEN);
  });

  it('gives up on a hanging server after 5 seconds so logout is never stuck', async () => {
    jest.useFakeTimers();
    post.mockImplementationOnce(
      (_name, _schema, _body, options) =>
        new Promise((_resolve, reject) =>
          options?.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
        ),
    );
    const done = revokePushToken('access', 'logout');
    await jest.advanceTimersByTimeAsync(5000);
    await done;
    expect(await AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('does nothing when no token was registered', async () => {
    await AsyncStorage.removeItem(PUSH_TOKEN_STORAGE_KEY);
    await revokePushToken('access', 'logout');
    expect(post).not.toHaveBeenCalled();
  });
});
