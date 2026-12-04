import { z } from 'zod';

/**
 * Public runtime configuration. EXPO_PUBLIC_* values are inlined into the
 * bundle at build time, so they must never be secrets (the publishable key is
 * public by design; RLS and the Edge Functions protect data).
 */
const envSchema = z.object({
  supabaseUrl: z.url(),
  supabasePublishableKey: z.string().min(20),
  /** Public website (legal pages, decision 55). Optional: without it policies stay in-app. */
  webBaseUrl: z.url().optional(),
});
export type PublicEnv = z.infer<typeof envSchema>;

let cached: PublicEnv | null = null;

export function publicEnv(): PublicEnv {
  if (cached) return cached;
  const parsed = envSchema.safeParse({
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
    supabasePublishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    webBaseUrl: process.env.EXPO_PUBLIC_WEB_BASE_URL?.trim() || undefined,
  });
  if (!parsed.success) {
    throw new Error(
      'EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be set (see apps/mobile/.env.example).',
    );
  }
  cached = parsed.data;
  return cached;
}
