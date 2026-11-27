import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, type AppStateStatus } from 'react-native';
import { publicEnv } from './env';
import { createChunkedStorage } from './secure-session-storage';

/**
 * The single Supabase client of the app. Sessions persist only in the
 * chunked secure store (master §13.5); a failed refresh signs the user out,
 * which clears the stored session. Auto-refresh runs only while the app is in
 * the foreground.
 */
let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (client) return client;
  const env = publicEnv();
  client = createClient(env.supabaseUrl, env.supabasePublishableKey, {
    auth: {
      storage: createChunkedStorage(),
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });
  const current = client;
  const onChange = (state: AppStateStatus) => {
    if (state === 'active') void current.auth.startAutoRefresh();
    else void current.auth.stopAutoRefresh();
  };
  AppState.addEventListener('change', onChange);
  return client;
}

/** Current access token, or null for guests. */
export async function accessToken(): Promise<string | null> {
  const { data } = await supabase().auth.getSession();
  return data.session?.access_token ?? null;
}
