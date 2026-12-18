import {
  gramsPerMl,
  HIGH_RULES,
  HIGHLIGHT_RULE_STATUS,
  isMilkBaseUnit,
  liquidHighlights,
  NUTRIENT_KEYS,
  NUTRIENTS,
  type NutrientsPer100g,
  nutritionHighlights,
  type NutritionSource,
} from '@samkrushi/shared';
import type { Metadata } from 'next';
import { Icon } from '@/components/ui/icons';
import {
  Badge,
  buttonClass,
  Card,
  EmptyState,
  formatDateTimeIst,
  Kpi,
  Note,
  PageHeader,
  Segmented,
  Table,
  Tabs,
  Td,
  Th,
  Toolbar,
  toolbarInputClass,
} from '@/components/ui/primitives';
import { can, requireStaff } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { HighlightChips } from './highlight-chips';
import { IFCT_COLUMNS, ifctOption, type IfctRow } from './ifct';
import { type DrawerNutrition, type DrawerSize, NutritionDrawer } from './nutrition-drawer';

export const metadata: Metadata = { title: 'Nutrition · Products & Availability' };

type Status = 'approved' | 'draft' | 'not_matched' | 'weight_missing';

const STATUS_BADGE: Record<Status, { label: string; tone: 'success' | 'warning' | 'danger' }> = {
  approved: { label: 'Approved', tone: 'success' },
  draft: { label: 'Draft', tone: 'warning' },
  weight_missing: { label: 'Weight missing', tone: 'warning' },
  not_matched: { label: 'Not matched', tone: 'danger' },
};

interface SourceSku {
  id: string;
  label: string;
  pack_quantity: number | string;
  approx_net_grams: number | string | null;
  version: number;
  is_active: boolean;
  display_order: number;
}
interface SourceNutrition extends Record<string, unknown> {
  status: 'draft' | 'approved';
  source: NutritionSource;
  ifct_code: string | null;
  version: number;
  updated_by: string | null;
  updated_at: string;
  ifct: IfctRow | IfctRow[] | null;
}
interface SourceProduct {
  id: string;
  product_code: string;
  name: string;
  base_unit: string;
  category: {
    code: string;
    name: string;
    display_order: number;
    parent: { code: string; name: string; display_order: number } | null;
  } | null;
  images: { storage_key: string; is_primary: boolean; display_order: number }[];
  skus: SourceSku[];
  nutrition: SourceNutrition | SourceNutrition[] | null;
}

/** Sizes whose weight staff enter: pieces, bunches and milk bottles (decision 97, ADR-0022 §2). */
const WEIGHED_UNITS = new Set(['piece', 'bunch', 'ml']);
const one = <T,>(value: T | T[] | null): T | null =>
  Array.isArray(value) ? (value[0] ?? null) : value;
const grams = (value: number | string | null) =>
  value === null ? '' : String(Number(value)).replace(/\.0$/, '');

function per100g(row: SourceNutrition): NutrientsPer100g {
  return Object.fromEntries(
    NUTRIENT_KEYS.map((key) => {
      const value = row[NUTRIENTS[key].column];
      return [key, value === null || value === undefined ? null : String(Number(value))];
    }),
  ) as NutrientsPer100g;
}

function imageUrl(key: string): string {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');
  return `${base}/storage/v1/object/public/product-images/${key.split('/').map(encodeURIComponent).join('/')}`;
}

const loadedFormat = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'Asia/Kolkata',
});

const HIGHLIGHT_OPTIONS = HIGH_RULES.map((rule) => ({
  value: rule.key,
  label: `High in ${rule.name}`,
}));

/**
 * Products & availability › Nutrition (design 13, ADR-0020 §7): every product's IFCT match,
 * values, highlights, size weights and status. Catalog viewers read; super_admin and operations
 * edit in the drawer.
 */
export default async function NutritionPage({
  searchParams,
}: {
  searchParams: Promise<{ group?: string; q?: string; status?: string; hl?: string }>;
}) {
  const session = await requireStaff();
  const raw = await searchParams;
  if (!can(session, 'viewCatalog')) {
    return <EmptyState title="Nutrition is not available for your role" />;
  }
  const canEdit = can(session, 'manageNutrition');
  const supabase = await createSupabaseServerClient();

  const [{ data: productData, error }, { data: latest }] = await Promise.all([
    supabase
      .from('products')
      .select(
        'id, product_code, name, base_unit, ' +
          'category:categories(code, name, display_order, parent:parent_id(code, name, display_order)), ' +
          'images:product_images(storage_key, is_primary, display_order), ' +
          'skus:product_skus(id, label, pack_quantity, approx_net_grams, version, is_active, display_order), ' +
          `nutrition:product_nutrition(status, source, ifct_code, version, updated_by, updated_at, ${NUTRIENT_KEYS.map((k) => NUTRIENTS[k].column).join(', ')}, ifct:ifct_foods(${IFCT_COLUMNS}))`,
      )
      .eq('is_active', true)
      .order('display_order')
      .order('name'),
    supabase
      .from('ifct_foods')
      .select('loaded_at, data_version')
      .order('loaded_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const products = (productData ?? []) as unknown as SourceProduct[];

  const editorIds = [
    ...new Set(
      products.map((p) => one(p.nutrition)?.updated_by).filter((id): id is string => Boolean(id)),
    ),
  ];
  const { data: names } = editorIds.length
    ? await supabase.rpc('staff_display_names', { p_user_ids: editorIds })
    : { data: [] as { user_id: string; full_name: string }[] };
  const nameById = new Map((names ?? []).map((n) => [n.user_id, n.full_name]));

  const rows = products.map((p) => {
    const nutrition = one(p.nutrition);
    const skus = [...p.skus]
      .filter((s) => s.is_active)
      .sort((a, b) => a.display_order - b.display_order);
    const isCount = WEIGHED_UNITS.has(p.base_unit);
    const liquid = isMilkBaseUnit(p.base_unit);
    const density = liquid
      ? gramsPerMl(skus.map((s) => ({ volumeMl: s.pack_quantity, netGrams: s.approx_net_grams })))
      : null;
    const missingWeights = isCount ? skus.filter((s) => s.approx_net_grams === null).length : 0;
    const status: Status = !nutrition
      ? 'not_matched'
      : missingWeights > 0
        ? 'weight_missing'
        : nutrition.status;
    const group = p.category?.parent ?? p.category;
    const values = nutrition ? per100g(nutrition) : null;
    const food = nutrition ? one(nutrition.ifct) : null;
    const editor = nutrition?.updated_by
      ? (nameById.get(nutrition.updated_by) ?? 'staff')
      : 'the DEV seed';
    const drawer: DrawerNutrition | null =
      nutrition && values
        ? {
            source: nutrition.source,
            status: nutrition.status,
            version: nutrition.version,
            food: food ? ifctOption(food) : null,
            per100g: values,
            statusLine: `${nutrition.status === 'approved' ? 'Approved' : 'Draft'} · ${
              nutrition.status === 'approved' ? 'approved' : 'saved'
            } by ${editor}, ${formatDateTimeIst(nutrition.updated_at)}`,
          }
        : null;
    const sizes: DrawerSize[] = isCount
      ? skus.map((s) => ({
          id: s.id,
          label: s.label,
          version: s.version,
          approxNetGrams: grams(s.approx_net_grams),
          volumeMl: liquid ? Number(s.pack_quantity) : null,
        }))
      : [];
    const weightText = skus
      .map((s) =>
        isCount
          ? s.approx_net_grams === null
            ? `${s.label} · no weight yet`
            : `${s.label} ≈ ${Number(s.approx_net_grams).toLocaleString('en-IN')} g`
          : s.label,
      )
      .join(' · ');
    const image = [...p.images].sort(
      (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.display_order - b.display_order,
    )[0];
    return {
      p,
      nutrition,
      values,
      food,
      drawer,
      sizes,
      status,
      group,
      weightText,
      missingWeights,
      image,
      liquid,
      density,
    };
  });

  // Cards count every product, before the tab and filters.
  const approved = rows.filter((r) => r.nutrition?.status === 'approved').length;
  const drafts = rows.filter((r) => r.nutrition?.status === 'draft').length;
  const notMatched = rows.filter((r) => !r.nutrition).length;
  const weightMissing = rows.reduce((sum, r) => sum + r.missingWeights, 0);

  const groups = [
    ...new Map(
      rows
        .filter((r) => r.group)
        .sort((a, b) => (a.group?.display_order ?? 0) - (b.group?.display_order ?? 0))
        .map((r) => [r.group?.code ?? '', r.group?.name ?? '']),
    ),
  ];
  const needle = (raw.q ?? '').trim().toLowerCase();
  const shown = rows.filter((r) => {
    if (raw.group && r.group?.code !== raw.group) return false;
    if (raw.status && raw.status !== r.status) return false;
    if (raw.hl) {
      const has = r.values
        ? (r.liquid ? liquidHighlights(r.values, r.density) : nutritionHighlights(r.values)).some(
            (h) => h.key === raw.hl,
          )
        : false;
      if (!has) return false;
    }
    if (needle) {
      const haystack = [r.p.name, r.p.product_code, r.food?.name ?? '', r.food?.code ?? '']
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });

  const tabHref = (group?: string) => {
    const params = new URLSearchParams();
    if (group) params.set('group', group);
    for (const key of ['q', 'status', 'hl'] as const) if (raw[key]) params.set(key, raw[key]);
    const query = params.toString();
    return `/availability/nutrition${query ? `?${query}` : ''}`;
  };

  return (
    <>
      <PageHeader
        title="Products & availability"
        breadcrumb={[
          { label: 'Catalog & supply' },
          { label: 'Products & availability', href: '/availability' },
          { label: 'Nutrition' },
        ]}
        description={
          <span className="block max-w-[640px]">
            Nutrient values per 100 g of the raw edible part, from IFCT 2017 (ICMR–NIN). Match each
            product to an IFCT food, check the values and approve them.
          </span>
        }
        actions={
          <>
            <Segmented
              label="Products & availability views"
              items={[
                { href: '/availability', label: 'Availability' },
                { href: '/availability/nutrition', label: 'Nutrition', active: true },
              ]}
            />
            <span
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-line-2 bg-white px-3.5 text-[13px] font-semibold text-ink"
              data-testid="ifct-loaded"
            >
              <Icon name="layers" size={16} />
              {latest
                ? `IFCT 2017 · loaded ${loadedFormat.format(new Date(latest.loaded_at))}`
                : 'IFCT 2017 · not loaded'}
            </span>
          </>
        }
      />

      <div className="mb-[18px] grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Approved"
          value={approved}
          unit={`of ${rows.length}`}
          note="Shown in the app"
          icon="check"
          testId="nutrition-approved"
        />
        <Kpi
          label="Drafts"
          value={drafts}
          note="Waiting for review"
          icon="pencil"
          testId="nutrition-drafts"
        />
        <Kpi
          label="Not matched"
          value={notMatched}
          note="No IFCT food chosen yet"
          icon="alert"
          testId="nutrition-not-matched"
        />
        <Kpi
          label="Weight missing"
          value={weightMissing}
          note="Piece, bunch or bottle sizes"
          icon="clock"
          testId="nutrition-weight-missing"
        />
      </div>

      <Card flush>
        <Tabs
          inCard
          label="Categories"
          items={[
            { href: tabHref(), label: 'All products', count: rows.length, active: !raw.group },
            ...groups.map(([code, name]) => ({
              href: tabHref(code),
              label: name,
              count: rows.filter((r) => r.group?.code === code).length,
              active: raw.group === code,
            })),
          ]}
        />
        <form method="get">
          <Toolbar>
            {raw.group ? <input type="hidden" name="group" value={raw.group} /> : null}
            <input
              name="q"
              defaultValue={raw.q ?? ''}
              placeholder="Search products or IFCT foods"
              aria-label="Search products or IFCT foods"
              className={`${toolbarInputClass} w-72`}
            />
            <select
              name="status"
              defaultValue={raw.status ?? ''}
              aria-label="Status"
              className={toolbarInputClass}
            >
              <option value="">Status: Any</option>
              {(Object.keys(STATUS_BADGE) as Status[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_BADGE[s].label}
                </option>
              ))}
            </select>
            <select
              name="hl"
              defaultValue={raw.hl ?? ''}
              aria-label="Highlights"
              className={toolbarInputClass}
            >
              <option value="">Highlights: Any</option>
              {HIGHLIGHT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <button type="submit" className={buttonClass('secondary')}>
              Apply
            </button>
          </Toolbar>
        </form>
        {error ? (
          <div className="p-4">
            <EmptyState title="Products could not be loaded" />
          </div>
        ) : shown.length === 0 ? (
          <div className="p-4">
            <EmptyState title="No products match" />
          </div>
        ) : (
          <Table caption="Nutrient values by product" bare>
            <thead>
              <tr>
                <Th>Product</Th>
                <Th>IFCT food</Th>
                <Th className="text-right">kcal / 100 g</Th>
                <Th>
                  Highlights
                  {HIGHLIGHT_RULE_STATUS === 'dev' ? (
                    <span className="ml-1.5 rounded bg-surface px-1 text-[10px] tracking-normal normal-case">
                      DEV
                    </span>
                  ) : null}
                </Th>
                <Th>Weight per size</Th>
                <Th>Status</Th>
                {canEdit ? (
                  <Th>
                    <span className="sr-only">Edit</span>
                  </Th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.p.id} data-testid={`nutrition-row-${r.p.product_code}`}>
                  <Td>
                    <span className="flex items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-tint text-[13px] font-bold text-brand-deep">
                        {r.image ? (
                          // Storage thumbnails come from the Supabase origin the CSP allows;
                          // next/image would add style attributes, which the CSP blocks.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={imageUrl(r.image.storage_key)}
                            alt=""
                            width={36}
                            height={36}
                            className="size-9 object-cover"
                          />
                        ) : (
                          r.p.name.charAt(0)
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-semibold">{r.p.name}</span>
                        <span className="block text-[11.5px] text-ink-3">{r.p.category?.name}</span>
                      </span>
                    </span>
                  </Td>
                  <Td>
                    {r.nutrition?.source === 'supplier_label'
                      ? 'Supplier label'
                      : (r.food?.name ?? <span className="text-ink-3">—</span>)}
                  </Td>
                  <Td className="text-right font-semibold">
                    {r.values?.energyKcal ? Math.round(Number(r.values.energyKcal)) : '—'}
                  </Td>
                  <Td>
                    {r.values ? (
                      <HighlightChips
                        per100g={r.values}
                        max={3}
                        liquid={r.liquid}
                        density={r.density}
                      />
                    ) : (
                      '—'
                    )}
                  </Td>
                  <Td className="text-ink-2">{r.weightText || '—'}</Td>
                  <Td>
                    <Badge tone={STATUS_BADGE[r.status].tone}>{STATUS_BADGE[r.status].label}</Badge>
                  </Td>
                  {canEdit ? (
                    <Td>
                      <NutritionDrawer
                        productId={r.p.id}
                        productName={r.p.name}
                        countSizes={r.sizes}
                        nutrition={r.drawer}
                        liquid={r.liquid}
                      />
                    </Td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <div className="mt-[18px]">
        <Note icon="lock">
          Production stays blocked until NIN&apos;s written permission is recorded (decision 69).
          Every value shown to customers carries the IFCT citation and a not-medical-advice note.
        </Note>
      </div>
    </>
  );
}
