import { kcalFromKj, NUTRIENT_KEYS, NUTRIENTS, type NutrientsPer100g } from '@samkrushi/shared';

/** An IFCT food in the drawer, with its values as the app would show them. */
export interface IfctFoodOption {
  code: string;
  name: string;
  foodGroup: string;
  /** "Palak · Palakura": the Hindi and Telugu names from IFCT, if any. */
  localNames: string | null;
  energyKj: string;
  per100g: NutrientsPer100g;
}

export const IFCT_COLUMNS =
  'code, name, food_group, local_names, energy_kj, protein_g, fat_g, carbohydrate_g, fibre_g, calcium_mg, iron_mg, magnesium_mg, potassium_mg, vitamin_c_mg, folate_ug, beta_carotene_ug';

export type IfctRow = Record<string, string | number | null> & {
  code: string;
  name: string;
  food_group: string;
  local_names: string | null;
};

/** Hindi (H.) and Telugu (Tel.) names from IFCT's "A. …; B. …; H. …; Tel. …" list. */
function shortLocalNames(names: string | null): string | null {
  if (!names) return null;
  const pick = (prefix: string) =>
    new RegExp(`(?:^|;\\s*)${prefix}\\s+([^;]+)`).exec(names)?.[1]?.trim();
  const found = [pick('H\\.'), pick('Tel\\.')].filter((name): name is string => Boolean(name));
  return found.length ? [...new Set(found)].join(' · ') : null;
}

const plain = (value: string | number | null | undefined): string | null =>
  value === null || value === undefined ? null : String(Number(value));

export function ifctOption(row: IfctRow): IfctFoodOption {
  const per100g = {} as NutrientsPer100g;
  for (const key of NUTRIENT_KEYS) {
    per100g[key] =
      key === 'energyKcal'
        ? String(kcalFromKj(Number(row.energy_kj)))
        : key === 'vitaminB12Ug'
          ? null // not in IFCT 2017
          : plain(row[NUTRIENTS[key].column]);
  }
  return {
    code: row.code,
    name: row.name,
    foodGroup: row.food_group,
    localNames: shortLocalNames(row.local_names),
    energyKj: String(Number(row.energy_kj)),
    per100g,
  };
}
