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
  ChevronsDown,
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

function Arrow({ direction, size }: { direction: 'high' | 'low'; size: number }) {
  return (
    <Icon
      as={direction === 'high' ? ChevronsUp : ChevronsDown}
      size={size}
      color={direction === 'high' ? colors.up : colors.ink3}
      strokeWidth={2.6}
    />
  );
}

/** "High in vitamin A", "Low in fat" with the double arrows (decision 88); DEV until approved. */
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
    <View style={[styles.highlights, compact ? { gap: 8 } : null]} testID="nutrient-highlights">
      {shown.map((h) => (
        <View key={h.key} style={styles.highlight}>
          <Arrow direction={h.direction} size={compact ? 12 : 16} />
          <T size={compact ? 11 : 13} weight="semibold">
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
  const direction = new Map<NutrientKey, 'high' | 'low'>(
    highlights.map((h) => [h.key, h.direction]),
  );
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
            const d = direction.get(key);
            return (
              <View key={key} style={styles.cell}>
                <View style={styles.cellLabel}>
                  {d ? <Arrow direction={d} size={11} /> : null}
                  <T size={10.5} color={colors.ink2} numberOfLines={1} style={{ flexShrink: 1 }}>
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
      <T size={11.5} color={colors.ink2} style={{ flex: 1, lineHeight: 16 }}>
        {`${nutritionCitation(nutrition, sizeLabel)} ${NUTRITION_DISCLAIMER} `}
        <T
          size={11.5}
          weight="semibold"
          color={colors.deep}
          accessibilityRole="link"
          onPress={onAbout}
          testID="about-values"
        >
          About these values
        </T>
      </T>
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
    body: 'A green arrow pointing up marks a nutrient the food is high in. A grey arrow pointing down marks one it is low in.',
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
                <Arrow direction="high" size={13} />
                <Arrow direction="low" size={13} />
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
        <T size={10.5} color={colors.ink2} numberOfLines={1}>
          <T size={10.5} weight="bold">
            {kcal}
          </T>
          {' kcal · '}
          <T size={10.5} weight="bold">
            {protein}
          </T>
          {' protein'}
        </T>
        <T size={10.5} color={colors.ink2} numberOfLines={1}>
          <T size={10.5} weight="bold">
            {carbs}
          </T>
          {' carbs · '}
          <T size={10.5} weight="bold">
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
  cardBox: {
    marginTop: 4,
    backgroundColor: colors.surface,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
});
