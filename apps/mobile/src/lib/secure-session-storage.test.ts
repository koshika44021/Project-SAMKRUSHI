import {
  CHUNK_SIZE,
  createChunkedStorage,
  type KeyValueStore,
  safeKey,
} from './secure-session-storage';

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItemAsync: async (key) => data.get(key) ?? null,
    setItemAsync: async (key, value) => {
      data.set(key, value);
    },
    deleteItemAsync: async (key) => {
      data.delete(key);
    },
  };
}

describe('chunked secure session storage', () => {
  it('round-trips a session larger than one secure-store value', async () => {
    const store = memoryStore();
    const storage = createChunkedStorage(store);
    const session = 'x'.repeat(CHUNK_SIZE * 2 + 17);
    await storage.setItem('sb-127-auth-token', session);
    expect(store.data.get('sb-127-auth-token.n')).toBe('3');
    expect([...store.data.values()].every((v) => v.length <= CHUNK_SIZE)).toBe(true);
    await expect(storage.getItem('sb-127-auth-token')).resolves.toBe(session);
  });

  it('removes every chunk on sign-out and when rewriting a shorter value', async () => {
    const store = memoryStore();
    const storage = createChunkedStorage(store);
    await storage.setItem('k', 'a'.repeat(CHUNK_SIZE * 3));
    await storage.setItem('k', 'short');
    expect(store.data.size).toBe(2);
    await storage.removeItem('k');
    expect(store.data.size).toBe(0);
    await expect(storage.getItem('k')).resolves.toBeNull();
  });

  it('treats a torn write as no session', async () => {
    const store = memoryStore();
    const storage = createChunkedStorage(store);
    await storage.setItem('k', 'b'.repeat(CHUNK_SIZE + 5));
    store.data.delete('k.1');
    await expect(storage.getItem('k')).resolves.toBeNull();
    expect(store.data.size).toBe(0);
  });

  it('sanitises keys to the secure-store alphabet', () => {
    expect(safeKey('sb-127.0.0.1:54321-auth-token')).toBe('sb-127.0.0.1_54321-auth-token');
  });
});
