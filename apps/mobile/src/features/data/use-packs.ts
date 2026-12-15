import {
  type AppPackType,
  type CartLine,
  type CatalogProduct,
  DAY_PACK_NAMES,
  type DayPackCode,
  type FillSuggestion,
  type GramsByGroup,
  type HouseholdMember,
  meterAvailable,
  packCoverage,
  packTarget,
  suggestPackFill,
} from '@samkrushi/shared';
import { useQueries } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { useCartStore } from '@/store/cart-store';
import { useSession } from './auth';
import { useFamily } from './family';
import { fetchCatalog, queryKeys, useAppConfig, useCartProducts } from './queries';
import { useDelivery } from './use-delivery';

const NO_LINES: CartLine[] = [];
const NO_MEMBERS: HouseholdMember[] = [];
const NO_PRODUCTS = new Map<string, CatalogProduct>();

/** "3 days", "5 days", "1 week": the selector's short name for a pack type. */
export function packShortName(days: number): string {
  if (days % 7 === 0) return days === 7 ? '1 week' : `${days / 7} weeks`;
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

/** Grams as kilograms with one decimal: 4350 → "4.4". */
export function kg(grams: number): string {
  return String(Math.round(grams / 100) / 10);
}

/**
 * Keeps the selected pack on a shown type (ADR-0021 §3): at start-up an empty
 * cart follows the default type, and a type staff hide never stays selected.
 */
export function useSelectedPackGuard() {
  const config = useAppConfig().data?.packs;
  const hydrated = useCartStore((s) => s.hydrated);
  const selected = useCartStore((s) => s.cart.selected);
  const empty = useCartStore((s) => s.cart.packs.length === 0);
  const select = useCartStore((s) => s.select);
  const settled = useRef(false);
  useEffect(() => {
    if (!config || !hydrated || config.types.length === 0) return;
    const shown = config.types.some((t) => t.code === selected);
    if (!shown || (!settled.current && empty && selected !== config.defaultPack)) {
      select(config.defaultPack);
    }
    settled.current = true;
  }, [config, hydrated, selected, empty, select]);
}

/** Items and the display estimate of each pack in the cart (prices seen when adding). */
export function usePackSummaries(): {
  types: AppPackType[];
  selected: DayPackCode;
  summary: (packType: DayPackCode) => { items: number; estimatePaise: number };
  name: (packType: DayPackCode) => string;
} {
  const types = useAppConfig().data?.packs.types;
  const cart = useCartStore((s) => s.cart);
  return useMemo(() => {
    const summary = (packType: DayPackCode) => {
      const lines = cart.packs.find((p) => p.packType === packType)?.lines ?? NO_LINES;
      return {
        items: lines.length,
        estimatePaise: lines.reduce((sum, l) => sum + l.snapshot.pricePaise * l.quantity, 0),
      };
    };
    const name = (packType: DayPackCode) =>
      types?.find((t) => t.code === packType)?.name ?? DAY_PACK_NAMES[packType];
    return { types: types ?? [], selected: cart.selected, summary, name };
  }, [types, cart]);
}

export interface PackMeter {
  /** The meter is switched on, both groups are set and the type takes suggestions. */
  available: boolean;
  /** "Fill my pack" is switched on as well. */
  fillEnabled: boolean;
  signedIn: boolean;
  type: AppPackType | null;
  /** The family's grams for this pack; null without members with an age group. */
  target: (GramsByGroup & { members: number }) | null;
  coverage: GramsByGroup;
  members: HouseholdMember[];
  /** Whether any group is still short of its target. */
  hasGap: boolean;
}

/**
 * The coverage meter of one pack (ADR-0021 §7; decision 71): the family's
 * daily amounts × the pack's days against the vegetables and fruit in it.
 * Needs sign-in and at least one member with an age group.
 */
export function usePackMeter(packType: DayPackCode): PackMeter {
  const config = useAppConfig().data?.packs ?? null;
  const { session } = useSession();
  const family = useFamily(Boolean(session));
  const delivery = useDelivery();
  const lines = useCartStore(
    (s) => s.cart.packs.find((p) => p.packType === packType)?.lines ?? NO_LINES,
  );
  const products = useCartProducts(delivery.date, delivery.context?.zoneId).data ?? NO_PRODUCTS;
  const members = (session ? family.data : undefined) ?? NO_MEMBERS;
  return useMemo(() => {
    const type = config?.types.find((t) => t.code === packType) ?? null;
    const setting = config?.suggestions ?? null;
    const available = Boolean(config && type && setting && meterAvailable(config, packType));
    const target =
      available && config && type ? packTarget(members, config.targets, type.days) : null;
    const coverage =
      available && setting ? packCoverage(lines, products, setting) : { vegetablesG: 0, fruitG: 0 };
    return {
      available,
      fillEnabled: available && Boolean(setting?.fillEnabled),
      signedIn: Boolean(session),
      type,
      target,
      coverage,
      members,
      hasGap: Boolean(
        target && (coverage.vegetablesG < target.vegetablesG || coverage.fruitG < target.fruitG),
      ),
    };
  }, [config, packType, members, lines, products, session]);
}

/**
 * "Fill my pack" (decision 100): the products of the vegetable and fruit
 * groups for the delivery date, in catalog order, run through the shared
 * `suggestPackFill`. Loads only while the sheet is open.
 */
export function usePackFill(packType: DayPackCode, enabled: boolean) {
  const meter = usePackMeter(packType);
  const config = useAppConfig().data?.packs ?? null;
  const delivery = useDelivery();
  const cart = useCartStore((s) => s.cart);
  const setting = config?.suggestions ?? null;
  const codes =
    enabled && meter.fillEnabled && setting
      ? [...new Set([...setting.vegetableCategoryCodes, ...setting.fruitCategoryCodes])]
      : [];
  const date = delivery.date;
  const zoneId = delivery.context?.zoneId;
  const { loading, failed, products } = useQueries({
    queries: codes.map((code) => {
      const input = { businessDate: date ?? '', zoneId, categoryCode: code, pageSize: 100 };
      return {
        queryKey: queryKeys.catalog(input),
        queryFn: ({ signal }: { signal: AbortSignal }) => fetchCatalog(input, signal),
        enabled: Boolean(date),
      };
    }),
    combine: combinePages,
  });

  return useMemo(() => {
    const lines = cart.packs.find((p) => p.packType === packType)?.lines ?? NO_LINES;
    const otherPacks = new Map<string, number>();
    for (const pack of cart.packs) {
      if (pack.packType === packType) continue;
      for (const line of pack.lines) {
        otherPacks.set(line.skuId, (otherPacks.get(line.skuId) ?? 0) + line.quantity);
      }
    }
    const suggestions: FillSuggestion[] =
      setting && meter.target && !loading
        ? suggestPackFill({
            products,
            setting,
            target: meter.target,
            coverage: meter.coverage,
            inPack: new Set(lines.map((l) => l.productId)),
            otherPacks,
          })
        : [];
    return {
      meter,
      loading,
      failed,
      suggestions,
      products: new Map(products.map((p) => [p.productId, p])),
    };
  }, [products, cart, packType, setting, meter, loading, failed]);
}

/** The pages in the order of the setting's codes, each product once (catalog order). */
function combinePages(
  results: { data?: { products: CatalogProduct[] }; isLoading: boolean; isError: boolean }[],
) {
  const products: CatalogProduct[] = [];
  const seen = new Set<string>();
  for (const page of results) {
    for (const product of page.data?.products ?? []) {
      if (seen.has(product.productId)) continue;
      seen.add(product.productId);
      products.push(product);
    }
  }
  return {
    loading: results.some((r) => r.isLoading),
    failed: results.some((r) => r.isError),
    products,
  };
}
