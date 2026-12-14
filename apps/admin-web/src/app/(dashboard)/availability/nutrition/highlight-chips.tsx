import { type NutrientsPer100g, nutritionHighlights } from '@samkrushi/shared';
import { Icon } from '@/components/ui/icons';

/** "Vitamin C", "Fat": the nutrient of a highlight sentence, capitalised. */
function chipName(text: string): string {
  const name = text.replace(/^(High|Low) in /, '');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Highlight chips (design 13): a green double arrow up for "high in", a grey one down for "low
 * in" (decision 88). `sentence` writes "High in iron" as in the drawer.
 */
export function HighlightChips({
  per100g,
  max,
  sentence = false,
}: {
  per100g: NutrientsPer100g;
  max?: number;
  sentence?: boolean;
}) {
  const highlights = nutritionHighlights(per100g).slice(0, max);
  if (highlights.length === 0) return <span className="text-ink-3">—</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {highlights.map((h) => (
        <span
          key={h.key}
          className="inline-flex h-6 items-center gap-1 rounded-full border border-line bg-tint px-2 text-[11.5px] font-semibold whitespace-nowrap text-ink"
        >
          <Icon
            name={h.direction === 'high' ? 'chevronsUp' : 'chevronsDown'}
            size={14}
            className={h.direction === 'high' ? 'text-up' : 'text-ink-3'}
          />
          {sentence ? h.text : chipName(h.text)}
        </span>
      ))}
    </span>
  );
}
