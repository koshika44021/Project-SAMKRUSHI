'use server';

import { milkSizeAddSchema, milkSizeUpdateSchema } from '@samkrushi/shared';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireCapability } from '@/lib/auth/session';
import {
  type ActionResult,
  currentRequestId,
  failure,
  rpcFailure,
  validationFailure,
} from '@/lib/server/actions';
import { processPrivateImage, randomObjectKey } from '@/lib/server/images';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const PRODUCT_BUCKET = 'product-images';

function readPayload(formData: FormData): unknown {
  const raw = formData.get('payload');
  if (typeof raw !== 'string') return {};
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return {};
  }
}

function readFile(formData: FormData, name: string): File | null {
  const value = formData.get(name);
  return value instanceof File && value.size > 0 ? value : null;
}

const saveSchema = milkSizeUpdateSchema.extend({ productId: z.uuid() });

/**
 * The edit drawer of Milk › Products & limits (ADR-0022 §2; design m2-admin 12):
 * super_admin and operations. A new photo is checked and re-encoded, stored at
 * products/<product id>/, and set with the reason; then the price, daily limit and
 * listing are saved against the size's version. A replaced photo of this product is
 * deleted; DEV photos shared with other rows are left alone.
 */
export async function saveMilkSize(formData: FormData): Promise<ActionResult<{ version: number }>> {
  await requireCapability('manageMilk');
  const parsed = saveSchema.safeParse(readPayload(formData));
  if (!parsed.success) return validationFailure(parsed.error);
  const v = parsed.data;
  const requestId = await currentRequestId();
  const supabase = await createSupabaseServerClient();

  const photo = readFile(formData, 'photo');
  if (photo) {
    const processed = await processPrivateImage(photo);
    if (!processed.ok) {
      return failure('VALIDATION_ERROR', processed.message, {
        fieldErrors: [{ field: 'photo', message: processed.message }],
      });
    }
    const admin = createSupabaseAdminClient();
    const prefix = `products/${v.productId}`;
    const key = randomObjectKey(prefix);
    const { error: uploadError } = await admin.storage
      .from(PRODUCT_BUCKET)
      .upload(key, processed.webp, { contentType: 'image/webp', upsert: false });
    if (uploadError) {
      return failure('SERVICE_UNAVAILABLE', 'The photo could not be stored. Please try again.', {
        fieldErrors: [{ field: 'photo', message: 'The photo could not be stored.' }],
      });
    }
    const { data, error } = await supabase.rpc('admin_set_milk_photo', {
      p_product_id: v.productId,
      p_storage_key: key,
      p_reason: v.reason,
      p_request_id: requestId,
    });
    if (error) {
      await admin.storage.from(PRODUCT_BUCKET).remove([key]);
      return rpcFailure(error, 'photo');
    }
    const previous = (data as { previousKey?: string | null } | null)?.previousKey;
    if (previous && previous.startsWith(`${prefix}/`)) {
      await admin.storage.from(PRODUCT_BUCKET).remove([previous]);
    }
  }

  const { data, error } = await supabase.rpc('admin_update_milk_size', {
    p_sku_id: v.skuId,
    p_expected_version: v.expectedVersion,
    p_price_paise: v.pricePaise,
    p_daily_limit: v.dailyLimit,
    p_listed: v.listed,
    p_reason: v.reason,
    p_request_id: requestId,
  });
  revalidatePath('/milk/products');
  if (error) return rpcFailure(error);
  const version = (data as { version?: unknown } | null)?.version;
  return {
    ok: true,
    data: { version: typeof version === 'number' ? version : v.expectedVersion + 1 },
    message: 'Milk size saved.',
  };
}

/**
 * "Add milk product" (ADR-0022 §2): a new bottle size of a milk product, or a new milk
 * product with its first size, with a reason. Bottles are 500 ml to 2 L (decision 72).
 */
export async function addMilkSize(
  input: unknown,
): Promise<ActionResult<{ productId: string; skuId: string }>> {
  await requireCapability('manageMilk');
  const parsed = milkSizeAddSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const v = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_add_milk_size', {
    // The generated types don't model nullable arguments; exactly one of the two is set.
    p_product_id: v.productId as string,
    p_product_name: v.productName as string,
    p_volume_ml: v.volumeMl,
    p_price_paise: v.pricePaise,
    p_daily_limit: v.dailyLimit,
    p_listed: v.listed,
    p_reason: v.reason,
    p_request_id: await currentRequestId(),
  });
  if (error) return rpcFailure(error);
  revalidatePath('/milk/products');
  const created = data as { productId: string; skuId: string; label?: string };
  return {
    ok: true,
    data: { productId: created.productId, skuId: created.skuId },
    message: created.label ? `${created.label} bottle added.` : 'Bottle size added.',
  };
}
