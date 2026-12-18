import { liquidHighlights, type NutrientsPer100g, nutritionHighlights } from '@samkrushi/shared';
import { Icon } from '@/components/ui/icons';

/** "Vitamin C", "Fat": the nutrient of a highlight sentence, capitalised. */
function chipName(text: string): string {
  const name = text.replace(/^High in /, '');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Highlight chips (design 13): a green double arrow up for "high in" (decision 88; there are no
 * "low in" highlights, decision 98). `sentence` writes "High in iron" as in the drawer. Milk uses the
 * liquid conditions per 100 ml, from the bottle weight's grams per ml (ADR-0022 §2).
 */
export function HighlightChips({
  per100g,
  max,
  sentence = false,
  liquid = false,
  density = null,
}: {
  per100g: NutrientsPer100g;
  max?: number;
  sentence?: boolean;
  /** A liquid (milk): highlights per 100 ml, which need `density`. */
  liquid?: boolean;
  /** Grams per ml from the bottle weights; null until a bottle has a weight. */
  density?: number | null;
}) {
  const highlights = (
    liquid ? liquidHighlights(per100g, density) : nutritionHighlights(per100g)
  ).slice(0, max);
  if (highlights.length === 0) return <span className="text-ink-3">—</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {highlights.map((h) => (
        <span
          key={h.key}
          className="inline-flex h-6 items-center gap-1 rounded-full border border-line bg-tint px-2 text-[11.5px] font-semibold whitespace-nowrap text-ink"
        >
          <Icon name="chevronsUp" size={14} className="text-up" />
          {sentence ? h.text : chipName(h.text)}
        </span>
      ))}
    </span>
  );
}
