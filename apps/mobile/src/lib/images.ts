import { publicEnv } from './env';

/**
 * Public image URLs. Catalog URLs come from the server. For a LOCAL stack the
 * server builds them with 127.0.0.1, which an Android emulator cannot reach,
 * so a loopback origin is rewritten to the app's configured Supabase URL
 * (e.g. http://10.0.2.2:54321). Non-loopback URLs are never changed.
 */
const LOOPBACK = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?/;

export function resolveImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (!LOOPBACK.test(url)) return url;
  try {
    const base = publicEnv().supabaseUrl.replace(/\/$/, '');
    return LOOPBACK.test(base) ? url : url.replace(LOOPBACK, base);
  } catch {
    return url;
  }
}

/** Public `product-images` object URL for a storage key (categories, banners). */
export function productImageUrl(key: string | null | undefined): string | null {
  if (!key) return null;
  const base = publicEnv().supabaseUrl.replace(/\/$/, '');
  return `${base}/storage/v1/object/public/product-images/${key.split('/').map(encodeURIComponent).join('/')}`;
}

/** Photos (not transparent cut-outs) fill their tile instead of floating in it. */
export function isPhoto(url: string | null | undefined): boolean {
  return Boolean(url && /\.jpe?g($|\?)/i.test(url));
}
