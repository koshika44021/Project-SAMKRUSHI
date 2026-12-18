import {
  ADDRESS_COLUMNS,
  type Address,
  addressFromRow,
  appConfigDataSchema,
  archiveAddressRequestSchema,
  type CatalogProduct,
  type CatalogSku,
  catalogResponseDataSchema,
  deliverySlotsDataSchema,
  type PackCart,
  profileSchema,
  type ProfileUpdate,
  profileUpdateSchema,
  readAppConfig,
  readPackConfig,
  revalidatePackCart,
  type SaveAddressRequest,
  saveAddressDataSchema,
  serviceabilityDataSchema,
} from '@samkrushi/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiGet, apiPost } from '@/lib/api';
import { accessToken, supabase } from '@/lib/supabase';
import { useCartStore } from '@/store/cart-store';

/**
 * Data hooks for Phase 5 screens. Everything here reads backend-owned data
 * (ANDROID §5.1); screens only render it. Query keys include every input, so
 * a stale search response can never replace the result of a newer query.
 */
export const queryKeys = {
  appConfig: ['app-config'] as const,
  serviceability: (pin: string) => ['serviceability', pin] as const,
  slots: (zoneId: string) => ['slots', zoneId] as const,
  categories: ['categories'] as const,
  catalog: (input: CatalogInput) => ['catalog', input] as const,
  product: (productId: string, businessDate: string, zoneId?: string) =>
    ['product', productId, businessDate, zoneId ?? null] as const,
  profile: ['profile'] as const,
  addresses: ['addresses'] as const,
  cartRevalidation: (date: string, ids: string[]) => ['cart-revalidation', date, ids] as const,
};

export function useAppConfig() {
  return useQuery({
    queryKey: queryKeys.appConfig,
    queryFn: async ({ signal }) => {
      const data = await apiGet('get-app-config', appConfigDataSchema, {}, { signal });
      return { ...data, config: readAppConfig(data.settings), packs: readPackConfig(data) };
    },
    staleTime: 5 * 60_000,
  });
}

export function useServiceability(pin: string | null) {
  return useQuery({
    queryKey: queryKeys.serviceability(pin ?? ''),
    queryFn: ({ signal }) =>
      apiGet('get-serviceability', serviceabilityDataSchema, { pin: pin ?? '' }, { signal }),
    enabled: Boolean(pin),
    staleTime: 60_000,
  });
}

export function useDeliverySlots(zoneId: string | null, days = 7) {
  return useQuery({
    queryKey: queryKeys.slots(zoneId ?? ''),
    queryFn: ({ signal }) =>
      apiGet(
        'get-delivery-slots',
        deliverySlotsDataSchema,
        { zoneId: zoneId ?? '', days: String(days) },
        { signal },
      ),
    enabled: Boolean(zoneId),
  });
}

const categoryRowSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  display_order: z.int(),
  parent_id: z.uuid().nullable(),
  image_storage_key: z.string().nullable(),
});
export type CategoryRow = z.infer<typeof categoryRowSchema>;

export interface CategoryTree {
  /** Groups (one level) with their leaf categories, in display order. */
  groups: { group: CategoryRow; children: CategoryRow[] }[];
  /** Leaf categories that belong to no group. */
  ungrouped: CategoryRow[];
  byCode: Map<string, CategoryRow>;
  /** Group of a leaf (or the group itself). */
  groupOf: (code: string) => CategoryRow | null;
}

export function buildCategoryTree(rows: readonly CategoryRow[]): CategoryTree {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const parents = new Set(rows.map((r) => r.parent_id).filter(Boolean));
  const groups = rows
    .filter((r) => r.parent_id === null && parents.has(r.id))
    .map((group) => ({ group, children: rows.filter((r) => r.parent_id === group.id) }));
  const ungrouped = rows.filter((r) => r.parent_id === null && !parents.has(r.id));
  const byCode = new Map(rows.map((r) => [r.code, r]));
  return {
    groups,
    ungrouped,
    byCode,
    groupOf: (code) => {
      const row = byCode.get(code);
      if (!row) return null;
      return row.parent_id ? (byId.get(row.parent_id) ?? null) : row;
    },
  };
}

/** Category list: RLS-direct, active rows only (master §7). */
export function useCategories() {
  return useQuery({
    queryKey: queryKeys.categories,
    queryFn: async () => {
      // Produce only: milk has its own place on Home (ADR-0022 §8).
      const { data, error } = await supabase()
        .from('categories')
        .select('id, code, name, display_order, parent_id, image_storage_key')
        .eq('kind', 'produce')
        .order('display_order')
        .order('name');
      if (error) throw error;
      return z.array(categoryRowSchema).parse(data);
    },
    select: buildCategoryTree,
    staleTime: 10 * 60_000,
  });
}

export interface CatalogInput {
  businessDate: string;
  zoneId?: string | undefined;
  categoryCode?: string | undefined;
  q?: string | undefined;
  page?: number;
  pageSize?: number;
}

export function fetchCatalog(input: CatalogInput, signal?: AbortSignal) {
  return apiGet(
    'get-catalog',
    catalogResponseDataSchema,
    {
      businessDate: input.businessDate,
      zoneId: input.zoneId,
      categoryCode: input.categoryCode,
      q: input.q?.trim() || undefined,
      page: String(input.page ?? 1),
      pageSize: String(input.pageSize ?? 50),
    },
    { signal },
  );
}

export function useCatalog(input: CatalogInput | null) {
  return useQuery({
    queryKey: queryKeys.catalog(input ?? { businessDate: '' }),
    queryFn: ({ signal }) => fetchCatalog(input ?? { businessDate: '' }, signal),
    enabled: Boolean(input?.businessDate),
    placeholderData: keepPreviousData,
  });
}

const productDetailDataSchema = z.object({
  businessDate: z.string(),
  product: catalogResponseDataSchema.shape.products.element,
});

export function useProductDetail(
  productId: string | null,
  businessDate: string | null,
  zoneId?: string,
) {
  return useQuery({
    queryKey: queryKeys.product(productId ?? '', businessDate ?? '', zoneId),
    queryFn: ({ signal }) =>
      apiGet(
        'get-product-detail',
        productDetailDataSchema,
        { productId: productId ?? '', businessDate: businessDate ?? '', zoneId },
        { signal },
      ),
    enabled: Boolean(productId && businessDate),
  });
}

/**
 * Cart revalidation (master §13.4, ADR-0021 §3): reads the CURRENT SKUs for
 * the cart's products for the delivery date (including unavailable ones) and
 * flags each line of each pack; a size's total across the ticked packs counts
 * against its maximum. Lines are never changed or dropped here. The products
 * come back too, for the nutrient lines and the coverage meter.
 */
export function useCartRevalidation(businessDate: string | null, zoneId?: string) {
  const cart = useCartStore((state) => state.cart);
  const shown = useAppConfig().data?.packs.types.map((t) => t.code);
  const productIds = cartProductIds(cart);
  return useQuery({
    queryKey: queryKeys.cartRevalidation(businessDate ?? '', productIds),
    queryFn: ({ signal }) => fetchCartProducts(businessDate ?? '', zoneId, productIds, signal),
    enabled: Boolean(businessDate) && productIds.length > 0,
    // Recomputed on every quantity or tick change without refetching.
    select: ({ skus, products }) => ({
      packs: revalidatePackCart(cart, skus, shown),
      products,
    }),
    staleTime: 0,
  });
}

/**
 * Catalog entries of some products, unavailable ones included: the nutrient
 * lines of an order's rows (values per 100 g and the sizes' net grams).
 */
export function useCatalogProducts(
  productIds: readonly string[],
  businessDate: string | null,
  zoneId?: string,
) {
  const ids = [...new Set(productIds)].sort();
  return useQuery({
    queryKey: ['catalog-products', businessDate ?? '', ids] as const,
    queryFn: ({ signal }) => fetchCartProducts(businessDate ?? '', zoneId, ids, signal),
    enabled: Boolean(businessDate) && ids.length > 0,
    select: ({ products }) => products,
    staleTime: 10 * 60_000,
  });
}

/**
 * The catalog entries of the cart's products, for the coverage meter. Shares
 * the revalidation query, but keeps the previous result while a newly added
 * product loads, so the meter doesn't blink.
 */
export function useCartProducts(businessDate: string | null, zoneId?: string) {
  const cart = useCartStore((state) => state.cart);
  const productIds = cartProductIds(cart);
  return useQuery({
    queryKey: queryKeys.cartRevalidation(businessDate ?? '', productIds),
    queryFn: ({ signal }) => fetchCartProducts(businessDate ?? '', zoneId, productIds, signal),
    enabled: Boolean(businessDate) && productIds.length > 0,
    select: ({ products }) => products,
    placeholderData: keepPreviousData,
  });
}

function cartProductIds(cart: PackCart): string[] {
  return [
    ...new Set(cart.packs.flatMap((pack) => pack.lines.map((line) => line.productId))),
  ].sort();
}

async function fetchCartProducts(
  businessDate: string,
  zoneId: string | undefined,
  productIds: string[],
  signal?: AbortSignal,
) {
  const data = await apiGet(
    'get-catalog',
    catalogResponseDataSchema,
    {
      businessDate,
      zoneId,
      includeUnavailable: 'true',
      productIds: productIds.join(','),
      pageSize: '100',
    },
    { signal },
  );
  const skus = new Map<string, CatalogSku>();
  const products = new Map<string, CatalogProduct>();
  for (const product of data.products) {
    products.set(product.productId, product);
    for (const sku of product.skus) skus.set(sku.skuId, sku);
  }
  return { skus, products };
}

// ----------------------------------------------------------- customer data
export function useProfile(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.profile,
    queryFn: async () => {
      const { data: auth } = await supabase().auth.getUser();
      const { data, error } = await supabase()
        .from('profiles')
        .select('full_name, email, phone_e164')
        .eq('id', auth.user?.id ?? '')
        .maybeSingle();
      if (error) throw error;
      return profileSchema.parse({
        fullName: data?.full_name ?? null,
        email: data?.email ?? null,
        phone: data?.phone_e164 ?? null,
      });
    },
    enabled,
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: unknown) => {
      const value: ProfileUpdate = profileUpdateSchema.parse(input);
      const { data, error } = await supabase().rpc('customer_update_profile', {
        p_full_name: value.fullName,
        p_email: value.email ?? null,
      });
      if (error) throw error;
      return profileSchema.parse(data);
    },
    onSuccess: (profile) => queryClient.setQueryData(queryKeys.profile, profile),
  });
}

/** Own non-archived addresses, RLS-direct (master §7). */
export function useAddresses(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.addresses,
    queryFn: async (): Promise<Address[]> => {
      const { data, error } = await supabase()
        .from('customer_addresses')
        .select(ADDRESS_COLUMNS)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []).map((row) => addressFromRow(row as Record<string, unknown>));
    },
    enabled,
  });
}

export function useSaveAddress() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (request: SaveAddressRequest) =>
      apiPost('save-address', saveAddressDataSchema, request, { token: await accessToken() }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.addresses }),
  });
}

export function useArchiveAddress() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { addressId: string; expectedVersion: number }) =>
      apiPost(
        'archive-address',
        z.object({ id: z.uuid(), archived: z.literal(true) }),
        archiveAddressRequestSchema.parse(input),
        { token: await accessToken() },
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.addresses }),
  });
}
