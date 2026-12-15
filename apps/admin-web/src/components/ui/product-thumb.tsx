import { cx } from './primitives';

/** Public URL of a product image key in the `product-images` bucket. */
export function productImageSrc(key: string): string {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');
  return `${base}/storage/v1/object/public/product-images/${key.split('/').map(encodeURIComponent).join('/')}`;
}

/**
 * A product picture on a tint tile (design `.thumb`), or the first letter
 * without one. A plain <img>: storage images come from the Supabase origin the
 * CSP allows, and next/image would add style attributes, which the CSP blocks.
 */
export function ProductThumb({
  imageKey,
  name,
  size = 40,
}: {
  imageKey: string | null;
  name: string;
  size?: 36 | 40 | 44;
}) {
  return (
    <span
      className={cx(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-tint text-[13px] font-bold text-brand-deep',
        size === 36 ? 'size-9' : size === 40 ? 'size-10' : 'size-11',
      )}
    >
      {imageKey ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={productImageSrc(imageKey)}
          alt=""
          width={size}
          height={size}
          className="size-[82%] object-contain"
        />
      ) : (
        name.charAt(0)
      )}
    </span>
  );
}
