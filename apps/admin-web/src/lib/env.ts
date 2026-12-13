import { z } from 'zod';

/**
 * Environment contract for admin-web. Public values are safe to expose; the
 * secret key is read ONLY in server-only modules (src/lib/supabase/admin.ts).
 */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

/**
 * Tech support number for the dashboard Help button (decision 94), E.164. Not a secret, but
 * read on the server so it can change per deployment. Null when unset or malformed.
 */
export function techSupportPhone(): string | null {
  const value = process.env.TECH_SUPPORT_PHONE?.trim();
  return value && /^\+[1-9]\d{7,14}$/.test(value) ? value : null;
}

let cachedPublic: PublicEnv | undefined;

export function publicEnv(): PublicEnv {
  cachedPublic ??= publicEnvSchema.parse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  return cachedPublic;
}
