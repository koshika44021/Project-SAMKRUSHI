import {
  type CatalogProduct,
  type CatalogSku,
  formatNutrient,
  HIGHLIGHT_RULE_STATUS,
  KEY_NUTRIENTS,
  type NutrientAmounts,
  NUTRIENT_KEYS,
  type NutrientKey,
  NUTRIENTS,
  NUTRITION_DISCLAIMER,
  nutritionCitation,
  type NutritionHighlight,
  nutrientsForSize,
  nutritionHighlights,
  type ProductNutrition,
} from '@samkrushi/shared';
import {
  ChevronDown,
  ChevronsUp,
  ChevronUp,
  FileText,
  Info,
  type LucideIcon,
  Package,
  ShieldCheck,
  Sprout,
} from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors } from '@/theme/tokens';
import { Sheet } from './blocks';
import { Button, Icon, IconBox, T } from './ui';

/**
 * Nutrient values in the app (ADR-0020 §6; designs m2-app 15–18; decisions 84, 88). Values
 * are approved, per 100 g from the server, and scaled here to the size the customer picks.
 */
export interface SkuNutrition {
  nutrition: ProductNutrition;
  amounts: NutrientAmounts;
  highlights: NutritionHighlight[];
}

/** Values for one size, or null when the product has none or the size has no weight. */
export function skuNutrition(
  product: CatalogProduct,
  sku: CatalogSku | undefined,
): SkuNutrition | null {
  if (!product.nutrition || !sku) return null;
  const amounts = nutrientsForSize(product.nutrition.per100g, sku.netGrams);
  if (!amounts) return null;
  return {
    nutrition: product.nutrition,
    amounts,
    highlights: nutritionHighlights(product.nutrition.per100g),
  };
}

const KEY_NOUNS: Record<(typeof KEY_NUTRIENTS)[number], string> = {
  energyKcal: 'kcal',
  proteinG: 'protein',
  carbohydrateG: 'carbs',
  fibreG: 'fibre',
};

/** "4.8 g" bold, then "protein"; energy is "165" bold, then "kcal". */
function keyParts(key: (typeof KEY_NUTRIENTS)[number], value: number | null): [string, string] {
  if (key === 'energyKcal') {
    return [value === null ? '—' : String(Math.round(value)), KEY_NOUNS[key]];
  }
  return [formatNutrient(key, value), KEY_NOUNS[key]];
}

/** The four key values as small tags under the product name (decision 84). */
export function KeyNutrientTags({ amounts }: { amounts: NutrientAmounts }) {
  return (
    <View style={styles.tags} testID="nutrient-tags">
      {KEY_NUTRIENTS.map((key) => {
        const [value, noun] = keyParts(key, amounts[key]);
        return (
          <View key={key} style={styles.tag}>
            <T size={12.5} weight="bold">
              {value}
              <T size={12.5} color={colors.ink2}>
                {` ${noun}`}
              </T>
            </T>
          </View>
        );
      })}
    </View>
  );
}

/** The green double arrow of "High in" (decision 88; no "Low in" highlights, decision 98). */
function Arrow({ size }: { size: number }) {
  return <Icon as={ChevronsUp} size={size} color={colors.up} strokeWidth={2.6} />;
}

/** "High in vitamin A" with the green double arrow; DEV until the founders approve the rule. */
export function HighlightRow({
  highlights,
  compact = false,
  max,
}: {
  highlights: NutritionHighlight[];
  /** Cards: short names ("Vit C"), small type. */
  compact?: boolean;
  max?: number;
}) {
  const shown = highlights.slice(0, max);
  if (shown.length === 0) return null;
  return (
    <View
      style={[styles.highlights, compact ? { columnGap: 8, rowGap: 0, marginTop: 3 } : null]}
      testID="nutrient-highlights"
    >
      {shown.map((h) => (
        <View key={h.key} style={styles.highlight}>
          <Arrow size={compact ? 11 : 16} />
          <T size={compact ? 10 : 13} weight="semibold">
            {compact ? h.short : h.text}
          </T>
        </View>
      ))}
      {HIGHLIGHT_RULE_STATUS === 'dev' && !compact ? (
        <View style={styles.dev}>
          <T size={10} weight="semibold" color={colors.ink2}>
            DEV
          </T>
        </View>
      ) : null}
    </View>
  );
}

/** "All nutrients · 500 g": a three-column grid of the 13 values (design 16). */
export function AllNutrients({
  amounts,
  highlights,
  sizeLabel,
}: {
  amounts: NutrientAmounts;
  highlights: NutritionHighlight[];
  sizeLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const high = new Set<NutrientKey>(highlights.map((h) => h.key));
  return (
    <View style={styles.all}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        style={styles.allHead}
        testID="all-nutrients"
      >
        <T size={14} weight="semibold" style={{ flex: 1 }}>
          {`All nutrients · ${sizeLabel}`}
        </T>
        <T size={12} color={colors.ink2}>
          {`${NUTRIENT_KEYS.length} values`}
        </T>
        <Icon as={open ? ChevronUp : ChevronDown} size={18} />
      </Pressable>
      {open ? (
        <View style={styles.grid} testID="all-nutrients-grid">
          {NUTRIENT_KEYS.map((key) => {
            return (
              <View key={key} style={styles.cell}>
                <View style={styles.cellLabel}>
                  {high.has(key) ? <Arrow size={11} /> : null}
                  <T
                    size={10.5}
                    color={colors.ink2}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                    style={{ flexShrink: 1 }}
                  >
                    {NUTRIENTS[key].label}
                  </T>
                </View>
                <T size={13} weight="semibold">
                  {formatNutrient(key, amounts[key])}
                </T>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** The citation and disclaimer line, with "About these values" (design 15). */
export function NutritionNote({
  nutrition,
  sizeLabel,
  onAbout,
}: {
  nutrition: ProductNutrition;
  sizeLabel: string;
  onAbout: () => void;
}) {
  return (
    <View style={styles.note}>
      <Icon as={Info} size={14} color={colors.ink3} />
      <View style={{ flex: 1 }}>
        <T size={11.5} color={colors.ink2} style={{ lineHeight: 16 }}>
          {`${nutritionCitation(nutrition, sizeLabel)} ${NUTRITION_DISCLAIMER}`}
        </T>
        {/* Its own touch target: a link nested in the paragraph is hard to tap on Android. */}
        <Pressable
          accessibilityRole="link"
          onPress={onAbout}
          hitSlop={8}
          style={{ alignSelf: 'flex-start', marginTop: 2 }}
          testID="about-values"
        >
          <T size={11.5} weight="semibold" color={colors.deep}>
            About these values
          </T>
        </Pressable>
      </View>
    </View>
  );
}

const ABOUT_ROWS: { icon: LucideIcon | null; title: string; body: string }[] = [
  {
    icon: FileText,
    title: 'Where they come from',
    body: 'Indian Food Composition Tables 2017 (IFCT), ICMR–National Institute of Nutrition, Hyderabad.',
  },
  {
    icon: Package,
    title: 'How we show them',
    body: 'IFCT gives values for 100 g of the raw, edible part. We scale them to the size you pick: 500 g shows five times the 100 g values.',
  },
  {
    icon: null,
    title: 'The arrows',
    body: 'A green arrow pointing up marks a nutrient the food is high in.',
  },
  {
    icon: Sprout,
    title: 'Natural variation',
    body: 'Fresh produce varies with season, region and variety, so treat the numbers as a guide.',
  },
  {
    icon: ShieldCheck,
    title: 'Not medical advice',
    body: 'For a diet plan or a health condition, ask a doctor or a dietitian.',
  },
];

/** "About these values" (design 18). */
export function AboutValuesSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Sheet compact visible={visible} onClose={onClose} title="About these values">
      <View style={{ gap: 12, marginBottom: 4 }}>
        {ABOUT_ROWS.map((row) => (
          <View key={row.title} style={styles.aboutRow}>
            {row.icon ? (
              <IconBox icon={row.icon} size={32} />
            ) : (
              <View style={styles.arrows}>
                <Arrow size={16} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <T size={13} weight="semibold">
                {row.title}
              </T>
              <T size={12} color={colors.ink2} style={{ lineHeight: 17 }}>
                {row.body}
              </T>
            </View>
          </View>
        ))}
      </View>
      <Button
        compact
        label="Got it"
        onPress={onClose}
        style={{ marginTop: 12 }}
        testID="about-ok"
      />
    </Sheet>
  );
}

/**
 * One line on pack, order and "Fill my pack" rows (design 09): energy and
 * protein for the line's quantity, and the main highlight.
 */
export function RowNutrition({
  product,
  sku,
  quantity,
}: {
  product: CatalogProduct;
  sku: CatalogSku;
  quantity: number;
}) {
  const values = skuNutrition(product, sku);
  if (!values) return null;
  const kcal = values.amounts.energyKcal;
  const protein = values.amounts.proteinG;
  const top = values.highlights[0];
  return (
    <View style={styles.rowLine} testID={`row-nutrition-${product.productCode}`}>
      <T size={10} color={colors.ink2} numberOfLines={1} style={{ flexShrink: 1 }}>
        <T size={10} weight="semibold">
          {kcal === null ? '—' : String(Math.round(kcal * quantity))}
        </T>
        {' kcal · '}
        <T size={10} weight="semibold">
          {formatNutrient('proteinG', protein === null ? null : protein * quantity)}
        </T>
        {top ? ' protein · ' : ' protein'}
      </T>
      {top ? (
        <>
          <Arrow size={10} />
          <T size={10} color={colors.ink2}>
            {top.short}
          </T>
        </>
      ) : null}
    </View>
  );
}

/** Two lines of key values and up to three highlights on a product card (design 05). */
export function CardNutrition({ product, sku }: { product: CatalogProduct; sku: CatalogSku }) {
  const values = skuNutrition(product, sku);
  if (!values) return null;
  const [kcal] = keyParts('energyKcal', values.amounts.energyKcal);
  const [protein] = keyParts('proteinG', values.amounts.proteinG);
  const [carbs] = keyParts('carbohydrateG', values.amounts.carbohydrateG);
  const [fibre] = keyParts('fibreG', values.amounts.fibreG);
  return (
    <View testID={`card-nutrition-${product.productCode}`}>
      <View style={styles.cardBox}>
        <T
          size={9.5}
          color={colors.ink2}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          <T size={9.5} weight="semibold" color={colors.ink}>
            {kcal}
          </T>
          {' kcal · '}
          <T size={9.5} weight="semibold" color={colors.ink}>
            {protein}
          </T>
          {' protein'}
        </T>
        <T
          size={9.5}
          color={colors.ink2}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          <T size={9.5} weight="semibold" color={colors.ink}>
            {carbs}
          </T>
          {' carbs · '}
          <T size={9.5} weight="semibold" color={colors.ink}>
            {fibre}
          </T>
          {' fibre'}
        </T>
      </View>
      <HighlightRow highlights={values.highlights} compact max={3} />
    </View>
  );
}

const styles = StyleSheet.create({
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  tag: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  highlights: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    marginTop: 6,
  },
  highlight: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  dev: {
    backgroundColor: colors.surface,
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  all: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    backgroundColor: colors.pure,
    overflow: 'hidden',
  },
  allHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, borderTopColor: colors.line },
  cell: {
    width: '33.333%',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.line,
  },
  cellLabel: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  note: { flexDirection: 'row', gap: 6, alignItems: 'flex-start', marginTop: 10 },
  aboutRow: { flexDirection: 'row', gap: 10 },
  arrows: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.tint,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLine: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 1 },
  cardBox: {
    marginTop: 4,
    backgroundColor: colors.surface,
    borderRadius: 7,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
});
