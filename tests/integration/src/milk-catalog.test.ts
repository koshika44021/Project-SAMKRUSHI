import {
  addBusinessDays,
  apiErrorSchema,
  apiSuccessSchema,
  catalogResponseDataSchema,
  milkCatalogDataSchema,
  toBusinessDate,
} from '@samkrushi/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, functionUrl, uniqueMobile, userClient } from './setup.ts';

// get-milk-catalog (ADR-0022 §2–§3): the listed milk sizes, the booking window decided by server
// time and the bottles each size still takes per date. The test adds its own milk product through
// the staff RPC of Milk › Products & limits.
const envelope = apiSuccessSchema(milkCatalogDataSchema);
const produceEnvelope = apiSuccessSchema(catalogResponseDataSchema);

/** Today's date next month, or the last day of a shorter month (decisions 73, 83). */
function sameDateNextMonth(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

let ops: SupabaseClient;
let productId = '';
let listedSku = '';
let hiddenSku = '';
const name = `IT Milk ${uniqueMobile()} (DEV)`;

beforeAll(async () => {
  ops = (await userClient('milk-ops', ['operations_admin'])).client;
  const listed = await ops.rpc('admin_add_milk_size', {
    p_product_id: null,
    p_product_name: name,
    p_volume_ml: 1000,
    p_price_paise: 6400,
    p_daily_limit: 4,
    p_listed: true,
    p_reason: 'Integration test milk',
  });
  expect(listed.error).toBeNull();
  ({ productId, skuId: listedSku } = listed.data as { productId: string; skuId: string });
  const hidden = await ops.rpc('admin_add_milk_size', {
    p_product_id: productId,
    p_product_name: null,
    p_volume_ml: 500,
    p_price_paise: 3400,
    p_daily_limit: 2,
    p_listed: false,
    p_reason: 'Integration test milk, hidden size',
  });
  expect(hidden.error).toBeNull();
  hiddenSku = (hidden.data as { skuId: string }).skuId;
});

// Products are never deleted: retire the test product so the app and Milk page don't show it.
afterAll(async () => {
  if (productId) {
    await admin
      .from('products')
      .update({ is_active: false, is_listable: false })
      .eq('id', productId);
  }
});

describe('get-milk-catalog', () => {
  it('lists the listed sizes with the window from tomorrow to today’s date next month', async () => {
    const response = await fetch(functionUrl('get-milk-catalog'));
    expect(response.status).toBe(200);
    const { data } = envelope.parse(await response.json());
    const today = toBusinessDate(new Date());
    expect(data.businessDate).toBe(today);
    expect(data.firstDate).toBe(addBusinessDays(today, 1));
    expect(data.lastDate).toBe(sameDateNextMonth(today));
    expect(new Date(data.firstCutoffAt).toISOString()).toBe(
      new Date(`${data.firstDate}T00:00:00+05:30`).toISOString(),
    );

    const milk = data.products.find((p) => p.productId === productId);
    expect(milk?.name).toBe(name);
    expect(milk?.sizes.map((s) => [s.skuId, s.label, s.volumeMl, s.pricePaise])).toEqual([
      [listedSku, '1 L', 1000, 6400],
    ]);
    expect(milk?.sizes.some((s) => s.skuId === hiddenSku)).toBe(false);
    const days = milk?.sizes[0]?.days ?? [];
    expect(days[0]).toEqual({ date: data.firstDate, maxBottles: 4 });
    expect(days.at(-1)?.date).toBe(data.lastDate);
    expect(days.every((day) => day.maxBottles === 4)).toBe(true);
  });

  it('is not part of the produce catalog', async () => {
    const response = await fetch(
      functionUrl('get-catalog', {
        businessDate: addBusinessDays(toBusinessDate(new Date()), 1),
        includeUnavailable: 'true',
        q: 'IT Milk',
      }),
    );
    const { data } = produceEnvelope.parse(await response.json());
    expect(data.products.some((p) => p.productId === productId)).toBe(false);
  });

  it('only answers GET', async () => {
    const response = await fetch(functionUrl('get-milk-catalog'), { method: 'POST', body: '{}' });
    expect(response.status).toBe(400);
    expect(apiErrorSchema.parse(await response.json()).error.code).toBe('VALIDATION_ERROR');
  });
});
