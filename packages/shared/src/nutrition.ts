import { z } from 'zod';

/**
 * Nutrient values (ADR-0020; M2 spec §4). Values are per 100 g of edible
 * portion and are scaled to the size the customer picks. Customers only ever
 * get approved values (the catalog functions drop drafts).
 */

export const NUTRIENT_KEYS = [
  'energyKcal',
  'proteinG',
  'fatG',
  'carbohydrateG',
  'fibreG',
  'calciumMg',
  'ironMg',
  'magnesiumMg',
  'potassiumMg',
  'vitaminCMg',
  'folateUg',
  'betaCaroteneUg',
  'vitaminB12Ug',
] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

export interface NutrientInfo {
  /** As the "All nutrients" grid writes it. */
  label: string;
  unit: 'kcal' | 'g' | 'mg' | 'µg';
  /** `product_nutrition` column. */
  column: string;
}

export const NUTRIENTS: Record<NutrientKey, NutrientInfo> = {
  energyKcal: { label: 'Energy', unit: 'kcal', column: 'energy_kcal' },
  proteinG: { label: 'Protein', unit: 'g', column: 'protein_g' },
  fatG: { label: 'Fat', unit: 'g', column: 'fat_g' },
  carbohydrateG: { label: 'Carbs', unit: 'g', column: 'carbohydrate_g' },
  fibreG: { label: 'Fibre', unit: 'g', column: 'fibre_g' },
  calciumMg: { label: 'Calcium', unit: 'mg', column: 'calcium_mg' },
  ironMg: { label: 'Iron', unit: 'mg', column: 'iron_mg' },
  magnesiumMg: { label: 'Magnesium', unit: 'mg', column: 'magnesium_mg' },
  potassiumMg: { label: 'Potassium', unit: 'mg', column: 'potassium_mg' },
  vitaminCMg: { label: 'Vitamin C', unit: 'mg', column: 'vitamin_c_mg' },
  folateUg: { label: 'Folate', unit: 'µg', column: 'folate_ug' },
  betaCaroteneUg: { label: 'β-carotene (vit A)', unit: 'µg', column: 'beta_carotene_ug' },
  vitaminB12Ug: { label: 'Vitamin B12', unit: 'µg', column: 'vitamin_b12_ug' },
};

/** The four key values under the product name and on cards (decision 84). */
export const KEY_NUTRIENTS = ['energyKcal', 'proteinG', 'carbohydrateG', 'fibreG'] as const;

export const NUTRITION_SOURCES = ['ifct_2017', 'supplier_label'] as const;
export type NutritionSource = (typeof NUTRITION_SOURCES)[number];

/** A stored value as a plain decimal string, or null when not reported. */
const nutrientValueSchema = z
  .string()
  .regex(/^\d+(\.\d+)?$/)
  .nullable();

export const nutrientsPer100gSchema = z.object(
  Object.fromEntries(NUTRIENT_KEYS.map((key) => [key, nutrientValueSchema])) as Record<
    NutrientKey,
    typeof nutrientValueSchema
  >,
);
export type NutrientsPer100g = z.infer<typeof nutrientsPer100gSchema>;

/** Approved values of a product, as `get-catalog` and `get-product-detail` return them. */
export const productNutritionSchema = z.object({
  source: z.enum(NUTRITION_SOURCES),
  ifctCode: z.string().nullable(),
  ifctName: z.string().nullable(),
  dataVersion: z.string(),
  per100g: nutrientsPer100gSchema,
});
export type ProductNutrition = z.infer<typeof productNutritionSchema>;

export type NutrientAmounts = Record<NutrientKey, number | null>;

/** Values for one size: value per 100 g × net grams ÷ 100 (M2 spec §4.6). */
export function nutrientsForSize(
  per100g: NutrientsPer100g,
  netGrams: string | number | null,
): NutrientAmounts | null {
  const grams = netGrams === null ? Number.NaN : Number(netGrams);
  if (!Number.isFinite(grams) || grams <= 0) return null;
  const result = {} as NutrientAmounts;
  for (const key of NUTRIENT_KEYS) {
    const value = per100g[key];
    result[key] = value === null ? null : (Number(value) * grams) / 100;
  }
  return result;
}

const numberFormat = new Map<number, Intl.NumberFormat>();
function grouped(value: number, decimals: number): string {
  let format = numberFormat.get(decimals);
  if (!format) {
    format = new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: 0,
      maximumFractionDigits: decimals,
    });
    numberFormat.set(decimals, format);
  }
  return format.format(value);
}

/**
 * "165 kcal", "4.8 g", "1,180 mg", "—" for not reported. Energy is a whole
 * number; other values keep one decimal below 100.
 */
export function formatNutrient(key: NutrientKey, value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const { unit } = NUTRIENTS[key];
  const decimals = key === 'energyKcal' || value >= 100 ? 0 : 1;
  return `${grouped(value, decimals)} ${unit}`;
}

// --------------------------------------------------------------- highlights
/**
 * The highlight rule of ADR-0020 §5: FSSAI (Advertising and Claims)
 * Regulations 2018, Schedule I (Version III, 04.10.2022), per 100 g of a
 * solid food. "High" uses only the High/Rich condition; percentages of RDA
 * use the ICMR–NIN 2020 values for a sedentary adult man, and the Codex
 * NRV for potassium. DEV until the founders approve it (decision 96).
 * There are no "Low in" highlights: nearly every vegetable is low in fat and
 * calories, so they were noise (decision 98).
 */
export const HIGHLIGHT_RULE_STATUS: 'dev' | 'approved' = 'dev';

interface HighRule {
  key: NutrientKey;
  /** At least this much per 100 g (solids) or per 100 ml (liquids). */
  min: number;
  short: string;
  name: string;
}

export const HIGH_RULES: readonly HighRule[] = [
  { key: 'proteinG', min: 10.8, short: 'Protein', name: 'protein' }, // 20 % of 54.0 g
  { key: 'fibreG', min: 6, short: 'Fibre', name: 'fibre' },
  { key: 'calciumMg', min: 300, short: 'Calcium', name: 'calcium' }, // 30 % of 1,000 mg
  { key: 'ironMg', min: 5.7, short: 'Iron', name: 'iron' }, // 30 % of 19 mg
  { key: 'magnesiumMg', min: 132, short: 'Magnesium', name: 'magnesium' }, // 30 % of 440 mg
  { key: 'potassiumMg', min: 1050, short: 'Potassium', name: 'potassium' }, // 30 % of 3,500 mg
  { key: 'vitaminCMg', min: 24, short: 'Vit C', name: 'vitamin C' }, // 30 % of 80 mg
  { key: 'folateUg', min: 90, short: 'Folate', name: 'folate' }, // 30 % of 300 µg
  // 30 % of 1,000 µg retinol = 300 µg, at 6 µg β-carotene per µg retinol.
  { key: 'betaCaroteneUg', min: 1800, short: 'Vit A', name: 'vitamin A' },
];

export interface NutritionHighlight {
  key: NutrientKey;
  /** Chip text on cards ("Vit C"). */
  short: string;
  /** Sentence text ("High in vitamin C"). */
  text: string;
}

/**
 * The same rule for liquids (milk, ADR-0022 §2): Schedule I's conditions per
 * 100 ml, where "high" is twice the "source" condition: protein 10 % of the
 * RDA, vitamins and minerals 15 %, with the reference values above. Fibre has
 * no per-100-ml condition. DEV until the founders approve the rule (decision 96).
 */
export const LIQUID_HIGH_RULES: readonly HighRule[] = [
  { key: 'proteinG', min: 5.4, short: 'Protein', name: 'protein' }, // 10 % of 54.0 g
  { key: 'calciumMg', min: 150, short: 'Calcium', name: 'calcium' }, // 15 % of 1,000 mg
  { key: 'ironMg', min: 2.85, short: 'Iron', name: 'iron' }, // 15 % of 19 mg
  { key: 'magnesiumMg', min: 66, short: 'Magnesium', name: 'magnesium' }, // 15 % of 440 mg
  { key: 'potassiumMg', min: 525, short: 'Potassium', name: 'potassium' }, // 15 % of 3,500 mg
  { key: 'vitaminCMg', min: 12, short: 'Vit C', name: 'vitamin C' }, // 15 % of 80 mg
  { key: 'folateUg', min: 45, short: 'Folate', name: 'folate' }, // 15 % of 300 µg
  // 15 % of 1,000 µg retinol = 150 µg, at 6 µg β-carotene per µg retinol.
  { key: 'betaCaroteneUg', min: 900, short: 'Vit A', name: 'vitamin A' },
];

function highlightsBy(
  rules: readonly HighRule[],
  valueOf: (key: NutrientKey) => number,
): NutritionHighlight[] {
  return rules
    .flatMap((rule) => {
      const value = valueOf(rule.key);
      return value >= rule.min ? [{ rule, strength: value / rule.min }] : [];
    })
    .sort((a, b) => b.strength - a.strength)
    .map(({ rule }): NutritionHighlight => ({
      key: rule.key,
      short: rule.short,
      text: `High in ${rule.name}`,
    }));
}

const numberOrNaN = (raw: string | null): number => (raw === null ? Number.NaN : Number(raw));

/**
 * "High in" highlights for a product's values per 100 g, the strongest
 * (value ÷ threshold) first. Cards show the first three.
 */
export function nutritionHighlights(per100g: NutrientsPer100g): NutritionHighlight[] {
  return highlightsBy(HIGH_RULES, (key) => numberOrNaN(per100g[key]));
}

/**
 * Grams per millilitre of a liquid, from its first size with a weight (staff
 * weigh the milk in a bottle); null when no size has one.
 */
export function gramsPerMl(
  sizes: readonly { volumeMl: number | string; netGrams: string | number | null }[],
): number | null {
  for (const size of sizes) {
    const ml = Number(size.volumeMl);
    const grams = size.netGrams === null ? Number.NaN : Number(size.netGrams);
    if (Number.isFinite(ml) && ml > 0 && Number.isFinite(grams) && grams > 0) return grams / ml;
  }
  return null;
}

/**
 * Highlights of a liquid from its values per 100 g: per 100 ml they are the
 * values × grams per ml. Without a weight there is no density, so none.
 */
export function liquidHighlights(
  per100g: NutrientsPer100g,
  density: number | null,
): NutritionHighlight[] {
  if (density === null || !Number.isFinite(density) || density <= 0) return [];
  return highlightsBy(LIQUID_HIGH_RULES, (key) => numberOrNaN(per100g[key]) * density);
}

/** The citation line: "IFCT 2017 (ICMR–NIN), per 100 g of the raw edible part, shown for 500 g." */
export function nutritionCitation(
  nutrition: Pick<ProductNutrition, 'source'>,
  sizeLabel: string,
): string {
  return nutrition.source === 'ifct_2017'
    ? `IFCT 2017 (ICMR–NIN), per 100 g of the raw edible part, shown for ${sizeLabel}.`
    : `Supplier label, per 100 g, shown for ${sizeLabel}.`;
}

/** The disclaimer next to every value (approved, decision 99). */
export const NUTRITION_DISCLAIMER = 'A guide only, not medical advice.';

// ------------------------------------------------------------- source rows
/** A `product_nutrition` row as the catalog functions select it (numbers may arrive as strings). */
export interface NutritionSourceRow {
  status: string;
  source: string;
  ifct_code: string | null;
  data_version: string;
  ifct?: { name: string } | { name: string }[] | null;
  [column: string]: unknown;
}

function decimalOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = typeof value === 'number' ? value.toString() : String(value);
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  return text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text;
}

/** Approved values for the customer contract, or null for drafts and missing rows. */
export function productNutritionFromRow(
  row: NutritionSourceRow | NutritionSourceRow[] | null | undefined,
): ProductNutrition | null {
  const one = Array.isArray(row) ? row[0] : row;
  if (!one || one.status !== 'approved') return null;
  if (!(NUTRITION_SOURCES as readonly string[]).includes(one.source)) return null;
  const ifct = Array.isArray(one.ifct) ? one.ifct[0] : one.ifct;
  const per100g = {} as NutrientsPer100g;
  for (const key of NUTRIENT_KEYS) per100g[key] = decimalOrNull(one[NUTRIENTS[key].column]);
  return {
    source: one.source as NutritionSource,
    ifctCode: one.ifct_code,
    ifctName: ifct?.name ?? null,
    dataVersion: one.data_version,
    per100g,
  };
}

// ------------------------------------------------------------ dashboard
/** Energy shown in the app for an IFCT value in kJ (the database rule: kJ ÷ 4.184, one decimal). */
export function kcalFromKj(kj: number): number {
  return Math.round((kj / 4.184) * 10) / 10;
}

/** Labels required on a supplier label (the database checks the same). */
export const LABEL_REQUIRED: readonly NutrientKey[] = [
  'energyKcal',
  'proteinG',
  'fatG',
  'carbohydrateG',
];

const labelValueSchema = z
  .string()
  .trim()
  .regex(/^(\d+(\.\d+)?)?$/, 'Enter a number');

/** The edit drawer's save (ADR-0020 §7): weights, then the values, then the approval. */
export const adminNutritionSaveSchema = z
  .object({
    productId: z.uuid(),
    /** Version of the product's values, or null when it has none yet. */
    expectedVersion: z.int().min(1).nullable(),
    source: z.enum(NUTRITION_SOURCES),
    ifctCode: z
      .string()
      .regex(/^[A-Z][0-9]{3}$/)
      .nullable(),
    /** Supplier label values per 100 g; empty means not on the label. */
    values: z.partialRecord(z.enum(NUTRIENT_KEYS), labelValueSchema).nullable(),
    /** False when the values are unchanged (approve or save weights only). */
    saveValues: z.boolean(),
    approve: z.boolean(),
    weights: z
      .array(
        z.object({
          skuId: z.uuid(),
          expectedVersion: z.int().min(1),
          grams: z
            .string()
            .trim()
            .regex(/^\d{1,6}(\.\d)?$/, 'Enter the weight in grams, with at most one decimal')
            .nullable(),
        }),
      )
      .max(20),
    reason: z.string().trim().min(3, 'Give a reason (at least 3 characters)').max(500),
  })
  .superRefine((value, ctx) => {
    if (value.source === 'ifct_2017' && !value.ifctCode) {
      ctx.addIssue({ code: 'custom', path: ['ifctCode'], message: 'Choose an IFCT food' });
    }
    if (value.source === 'supplier_label' && value.saveValues) {
      for (const key of LABEL_REQUIRED) {
        if (!value.values?.[key]) {
          ctx.addIssue({ code: 'custom', path: [key], message: 'Enter this value from the label' });
        }
      }
    }
  });
export type AdminNutritionSave = z.input<typeof adminNutritionSaveSchema>;

/** Columns the catalog functions select from `product_nutrition`. */
export const NUTRITION_SELECT = `status, source, ifct_code, data_version, ${NUTRIENT_KEYS.map(
  (key) => NUTRIENTS[key].column,
).join(', ')}, ifct:ifct_foods(name)`;
