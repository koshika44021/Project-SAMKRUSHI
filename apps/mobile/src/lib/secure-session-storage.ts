import * as SecureStore from 'expo-secure-store';

/**
 * Chunked secure session storage (master §13.5). Supabase sessions can exceed
 * the per-value size the Keystore/Keychain handles reliably, so values are
 * split across several secure-store entries plus a chunk-count entry. Every
 * chunk lives in the OS secure store (Android Keystore-backed). Tokens are
 * never logged.
 */
export interface KeyValueStore {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string, options?: SecureStore.SecureStoreOptions): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export const CHUNK_SIZE = 1800;
const MAX_CHUNKS = 32;

/** Secure-store keys allow only [A-Za-z0-9._-]. */
export function safeKey(key: string): string {
  return key.replace(/[^A-Za-z0-9._-]/g, '_');
}

export function createChunkedStorage(
  store: KeyValueStore = SecureStore,
  options: SecureStore.SecureStoreOptions = {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  },
) {
  const countKey = (key: string) => `${safeKey(key)}.n`;
  const chunkKey = (key: string, index: number) => `${safeKey(key)}.${index}`;

  async function removeItem(key: string): Promise<void> {
    const count = Number.parseInt((await store.getItemAsync(countKey(key))) ?? '0', 10) || 0;
    for (let i = 0; i < Math.min(count, MAX_CHUNKS); i += 1) {
      await store.deleteItemAsync(chunkKey(key, i));
    }
    await store.deleteItemAsync(countKey(key));
  }

  return {
    async getItem(key: string): Promise<string | null> {
      const count = Number.parseInt((await store.getItemAsync(countKey(key))) ?? '', 10);
      if (!Number.isInteger(count) || count <= 0 || count > MAX_CHUNKS) return null;
      const parts: string[] = [];
      for (let i = 0; i < count; i += 1) {
        const part = await store.getItemAsync(chunkKey(key, i));
        // A missing chunk means a torn write: treat the session as absent.
        if (part === null) {
          await removeItem(key);
          return null;
        }
        parts.push(part);
      }
      return parts.join('');
    },

    async setItem(key: string, value: string): Promise<void> {
      const count = Math.ceil(value.length / CHUNK_SIZE);
      if (count > MAX_CHUNKS) throw new Error('Session too large for secure storage');
      await removeItem(key);
      for (let i = 0; i < count; i += 1) {
        await store.setItemAsync(
          chunkKey(key, i),
          value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
          options,
        );
      }
      // The count is written last: a crash mid-write leaves no readable session.
      await store.setItemAsync(countKey(key), String(count), options);
    },

    removeItem,
  };
}
