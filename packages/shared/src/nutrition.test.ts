import { describe, expect, it } from 'vitest';
import { skuNetGrams } from './catalog.ts';
import {
  formatNutrient,
  gramsPerMl,
  HIGH_RULES,
  LIQUID_HIGH_RULES,
  liquidHighlights,
  NUTRIENT_KEYS,
  type NutrientsPer100g,
  nutrientsForSize,
  nutritionCitation,
  nutritionHighlights,
  productNutritionFromRow,
} from './nutrition.ts';

const none = Object.fromEntries(NUTRIENT_KEYS.map((key) => [key, null])) as NutrientsPer100g;
const values = (partial: Partial<NutrientsPer100g>): NutrientsPer100g => ({ ...none, ...partial });

// IFCT 2017 D075 (tomato, ripe, hybrid) as stored: kcal = 79 kJ ÷ 4.184.
const TOMATO = values({
  energyKcal: '18.9',
  proteinG: '0.76',
  fatG: '0.25',
  carbohydrateG: '3.2',
  fibreG: '1.58',
  vitaminCMg: '25.27',
  betaCaroteneUg: '1513',
});

describe('nutrientsForSize (M2 spec §4.6)', () => {
  it('scales values per 100 g to the size', () => {
    const half = nutrientsForSize(TOMATO, '500');
    expect(half?.energyKcal).toBeCloseTo(94.5);
    expect(half?.vitaminCMg).toBeCloseTo(126.35);
    expect(nutrientsForSize(TOMATO, 250)?.proteinG).toBeCloseTo(1.9);
  });

  it('keeps unreported values empty and needs a known weight', () => {
    expect(nutrientsForSize(TOMATO, '500')?.vitaminB12Ug).toBeNull();
    expect(nutrientsForSize(TOMATO, null)).toBeNull();
    expect(nutrientsForSize(TOMATO, '0')).toBeNull();
  });
});

describe('formatNutrient', () => {
  it('writes energy whole and other values with one decimal below 100', () => {
    expect(formatNutrient('energyKcal', 94.5)).toBe('95 kcal');
    expect(formatNutrient('proteinG', 4.8)).toBe('4.8 g');
    expect(formatNutrient('carbohydrateG', 27.5)).toBe('27.5 g');
    expect(formatNutrient('fibreG', 22)).toBe('22 g');
    expect(formatNutrient('potassiumMg', 1180.4)).toBe('1,180 mg');
    expect(formatNutrient('vitaminB12Ug', 0)).toBe('0 µg');
  });

  it('groups large numbers the Indian way and marks missing values', () => {
    expect(formatNutrient('betaCaroteneUg', 27000)).toBe('27,000 µg');
    expect(formatNutrient('betaCaroteneUg', 271150)).toBe('2,71,150 µg');
    expect(formatNutrient('vitaminB12Ug', null)).toBe('—');
  });
});

describe('nutritionHighlights (ADR-0020 §5, DEV until approved)', () => {
  it.each(HIGH_RULES.map((rule) => [rule.key, rule.min] as const))(
    'counts %s as high from %s per 100 g',
    (key, min) => {
      const at = nutritionHighlights(values({ [key]: String(min) }));
      expect(at.find((h) => h.key === key)?.text).toMatch(/^High in /);
      const below = nutritionHighlights(values({ [key]: String(min - 0.01) }));
      expect(below.find((h) => h.key === key)).toBeUndefined();
    },
  );

  it('shows no "Low in" highlights (decision 98)', () => {
    const lean = values({ energyKcal: '12', fatG: '0.1', proteinG: '0.5' });
    expect(nutritionHighlights(lean)).toEqual([]);
  });

  it('uses the FSSAI High condition and the ICMR–NIN 2020 values', () => {
    const byKey = Object.fromEntries(HIGH_RULES.map((rule) => [rule.key, rule.min]));
    // 20 % of 54 g protein; 30 % of 1,000 mg, 19 mg, 440 mg, 80 mg, 300 µg, 3,500 mg (Codex).
    expect(byKey).toMatchObject({
      proteinG: 10.8,
      fibreG: 6,
      calciumMg: 300,
      ironMg: 5.7,
      magnesiumMg: 132,
      vitaminCMg: 24,
      folateUg: 90,
      potassiumMg: 1050,
      // 300 µg retinol × 6 µg β-carotene per µg retinol.
      betaCaroteneUg: 1800,
    });
  });

  it('lists the strongest highs first, with card and sentence text', () => {
    expect(nutritionHighlights(TOMATO)).toEqual([
      { key: 'vitaminCMg', short: 'Vit C', text: 'High in vitamin C' },
    ]);
    // Spinach (C033): folate 142 µg (1.58×), β-carotene 2,605 µg (1.45×), vitamin C 30.3 mg (1.26×).
    const spinach = values({
      energyKcal: '24.4',
      fatG: '0.64',
      folateUg: '142',
      betaCaroteneUg: '2605',
      vitaminCMg: '30.28',
      ironMg: '2.95',
    });
    expect(nutritionHighlights(spinach).map((h) => h.short)).toEqual(['Folate', 'Vit A', 'Vit C']);
  });

  it('shows nothing for values that are not reported', () => {
    expect(nutritionHighlights(none)).toEqual([]);
  });
});

describe('productNutritionFromRow (only approved values reach customers)', () => {
  const row = {
    status: 'approved',
    source: 'ifct_2017',
    ifct_code: 'D075',
    data_version: 'IFCT 2017 (@ifct2017/compositions 2.0.9)',
    energy_kcal: '18.90',
    protein_g: 0.76,
    vitamin_c_mg: '25.27',
    vitamin_b12_ug: null,
    ifct: { name: 'Tomato, ripe, hybrid' },
  };

  it('turns an approved row into the contract with plain decimal strings', () => {
    const nutrition = productNutritionFromRow(row);
    expect(nutrition).toMatchObject({
      source: 'ifct_2017',
      ifctCode: 'D075',
      ifctName: 'Tomato, ripe, hybrid',
    });
    expect(nutrition?.per100g.energyKcal).toBe('18.9');
    expect(nutrition?.per100g.proteinG).toBe('0.76');
    expect(nutrition?.per100g.vitaminB12Ug).toBeNull();
    expect(nutrition?.per100g.fibreG).toBeNull();
  });

  it('drops drafts, missing rows and unknown sources', () => {
    expect(productNutritionFromRow({ ...row, status: 'draft' })).toBeNull();
    expect(productNutritionFromRow(null)).toBeNull();
    expect(productNutritionFromRow([])).toBeNull();
    expect(productNutritionFromRow({ ...row, source: 'guess' })).toBeNull();
    expect(productNutritionFromRow([{ ...row, ifct: [{ name: 'Listed' }] }])?.ifctName).toBe(
      'Listed',
    );
  });

  it('cites IFCT or the supplier label for the size shown', () => {
    expect(nutritionCitation({ source: 'ifct_2017' }, '500 g')).toBe(
      'IFCT 2017 (ICMR–NIN), per 100 g of the raw edible part, shown for 500 g.',
    );
    expect(nutritionCitation({ source: 'supplier_label' }, '1 L')).toBe(
      'Supplier label, per 100 g, shown for 1 L.',
    );
  });
});

describe('skuNetGrams (ADR-0020 §3)', () => {
  it('converts mass sizes exactly', () => {
    expect(skuNetGrams('kg', '0.5', null)).toEqual({ netGrams: '500', netGramsApprox: false });
    expect(skuNetGrams('kg', '1.25', null)).toEqual({ netGrams: '1250', netGramsApprox: false });
    expect(skuNetGrams('g', '250', null)).toEqual({ netGrams: '250', netGramsApprox: false });
  });

  it('uses the staff weight for piece and bunch sizes, if any', () => {
    expect(skuNetGrams('piece', '6', '720.0')).toEqual({ netGrams: '720', netGramsApprox: true });
    expect(skuNetGrams('bunch', '1', null)).toEqual({ netGrams: null, netGramsApprox: true });
  });

  it('uses the weight of the milk for a bottle (ADR-0022 §2)', () => {
    expect(skuNetGrams('ml', '1000', '1030.0')).toEqual({ netGrams: '1030', netGramsApprox: true });
    expect(skuNetGrams('ml', '500', null)).toEqual({ netGrams: null, netGramsApprox: true });
  });
});

describe('liquid highlights (ADR-0022 §2, DEV until approved)', () => {
  // IFCT 2017 L002 (milk, whole, cow) as stored.
  const MILK = values({
    energyKcal: '72.9',
    proteinG: '3.26',
    fatG: '4.48',
    carbohydrateG: '4.94',
    calciumMg: '118',
    potassiumMg: '115',
    vitaminCMg: '2.01',
  });

  it('takes grams per ml from the first size with a weight', () => {
    expect(
      gramsPerMl([
        { volumeMl: 500, netGrams: null },
        { volumeMl: '1000', netGrams: '1030' },
      ]),
    ).toBeCloseTo(1.03);
    expect(gramsPerMl([{ volumeMl: 500, netGrams: null }])).toBeNull();
    expect(gramsPerMl([])).toBeNull();
  });

  it('applies the per-100-ml conditions: high is twice the source condition', () => {
    for (const rule of LIQUID_HIGH_RULES) {
      // With a density of 1, the value per 100 g is the value per 100 ml.
      expect(
        liquidHighlights(values({ [rule.key]: String(rule.min) }), 1).map((h) => h.key),
      ).toEqual([rule.key]);
      expect(liquidHighlights(values({ [rule.key]: String(rule.min - 0.01) }), 1)).toEqual([]);
    }
    expect(LIQUID_HIGH_RULES.find((rule) => rule.key === 'proteinG')?.min).toBe(5.4);
    expect(LIQUID_HIGH_RULES.find((rule) => rule.key === 'calciumMg')?.min).toBe(150);
    expect(LIQUID_HIGH_RULES.some((rule) => rule.key === 'fibreG')).toBe(false);
  });

  it('scales the values per 100 g to 100 ml with the density', () => {
    // 146 mg per 100 g is 150.4 mg per 100 ml at 1.03 g per ml.
    expect(liquidHighlights(values({ calciumMg: '146' }), 1.03).map((h) => h.short)).toEqual([
      'Calcium',
    ]);
    expect(liquidHighlights(values({ calciumMg: '146' }), 1)).toEqual([]);
  });

  it('gives whole cow milk no "high in" highlights', () => {
    expect(liquidHighlights(MILK, 1.03)).toEqual([]);
  });

  it('shows none without a bottle weight', () => {
    expect(liquidHighlights(values({ calciumMg: '500' }), null)).toEqual([]);
  });
});
