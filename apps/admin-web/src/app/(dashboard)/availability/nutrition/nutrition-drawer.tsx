'use client';

import {
  formatNutrient,
  gramsPerMl,
  HIGHLIGHT_RULE_STATUS,
  LABEL_REQUIRED,
  NUTRIENT_KEYS,
  type NutrientKey,
  NUTRIENTS,
  type NutrientsPer100g,
  type NutritionSource,
} from '@samkrushi/shared';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { Drawer } from '@/components/ui/client';
import { Icon } from '@/components/ui/icons';
import { Alert, Badge, buttonClass, cx, Field, inputClass } from '@/components/ui/primitives';
import { saveProductNutrition, searchIfctFoods } from './actions';
import { HighlightChips } from './highlight-chips';
import type { IfctFoodOption } from './ifct';

/** The drawer's labels (design 14). */
const LABELS: Record<NutrientKey, string> = {
  energyKcal: 'Energy',
  proteinG: 'Protein',
  fatG: 'Total fat',
  carbohydrateG: 'Carbohydrate',
  fibreG: 'Dietary fibre',
  calciumMg: 'Calcium',
  ironMg: 'Iron',
  magnesiumMg: 'Magnesium',
  potassiumMg: 'Potassium',
  vitaminCMg: 'Vitamin C',
  folateUg: 'Folate',
  betaCaroteneUg: 'β-carotene',
  vitaminB12Ug: 'Vitamin B12',
};
const FIRST: readonly NutrientKey[] = [
  'energyKcal',
  'proteinG',
  'fatG',
  'carbohydrateG',
  'fibreG',
  'calciumMg',
  'ironMg',
  'vitaminCMg',
];
const MORE = NUTRIENT_KEYS.filter((key) => !FIRST.includes(key));

export interface DrawerSize {
  id: string;
  label: string;
  version: number;
  /** Staff weight in grams for piece, bunch and bottle sizes ("" when none). */
  approxNetGrams: string;
  /** A milk bottle's volume, for its grams per ml; null for pieces and bunches. */
  volumeMl?: number | null;
}

export interface DrawerNutrition {
  source: NutritionSource;
  status: 'draft' | 'approved';
  version: number;
  food: IfctFoodOption | null;
  per100g: NutrientsPer100g;
  /** "Draft · matched by Sravani R. today, 10:12 AM" */
  statusLine: string;
}

/** As the app shows it, for the selected size's 100 g ("3 mg"). */
const show = (key: NutrientKey, value: string | null) =>
  formatNutrient(key, value === null || value === '' ? null : Number(value));

/** As IFCT stores it ("2.95 mg"), so staff can check it against the book. */
const exact = (key: NutrientKey, value: string | null) =>
  value === null
    ? '—'
    : `${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })} ${NUTRIENTS[key].unit}`;

/**
 * Edit nutrition (design 14, ADR-0020 §7): match an IFCT food or type a supplier label, the
 * weight of each piece or bunch size, a reason, then Save draft or Approve values.
 */
export function NutritionDrawer({
  productId,
  productName,
  countSizes,
  nutrition,
  liquid = false,
}: {
  productId: string;
  productName: string;
  /** Piece, bunch and bottle sizes, which need a weight. */
  countSizes: DrawerSize[];
  nutrition: DrawerNutrition | null;
  /** Milk: highlights use the conditions per 100 ml (ADR-0022 §2). */
  liquid?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [searching, startSearch] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const labelInitial = (): Record<NutrientKey, string> =>
    Object.fromEntries(
      NUTRIENT_KEYS.map((key) => [
        key,
        nutrition?.source === 'supplier_label' ? (nutrition.per100g[key] ?? '') : '',
      ]),
    ) as Record<NutrientKey, string>;
  const weightInitial = () => Object.fromEntries(countSizes.map((s) => [s.id, s.approxNetGrams]));

  const [source, setSource] = useState<NutritionSource>(nutrition?.source ?? 'ifct_2017');
  const [food, setFood] = useState<IfctFoodOption | null>(nutrition?.food ?? null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<IfctFoodOption[]>([]);
  const [label, setLabel] = useState(labelInitial);
  const [weights, setWeights] = useState<Record<string, string>>(weightInitial);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const openDrawer = () => {
    setSource(nutrition?.source ?? 'ifct_2017');
    setFood(nutrition?.food ?? null);
    setQuery(nutrition?.food?.name ?? productName.replace(/\s*\(DEV\)$/, ''));
    setResults(nutrition?.food ? [nutrition.food] : []);
    setLabel(labelInitial());
    setWeights(weightInitial());
    setReason('');
    setErrors({});
    setError(null);
    setOpen(true);
  };

  const search = (text: string) => {
    setQuery(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      startSearch(async () => {
        const result = await searchIfctFoods(text);
        if (result.ok) setResults(result.data);
      });
    }, 250);
  };

  const labelValues = Object.fromEntries(
    NUTRIENT_KEYS.map((key) => [key, label[key].trim() === '' ? null : label[key].trim()]),
  ) as NutrientsPer100g;
  const current: NutrientsPer100g | null =
    source === 'ifct_2017' ? (food?.per100g ?? null) : labelValues;

  const valuesChanged =
    !nutrition ||
    nutrition.source !== source ||
    (source === 'ifct_2017'
      ? nutrition.food?.code !== food?.code
      : NUTRIENT_KEYS.some((key) => (nutrition.per100g[key] ?? '') !== label[key].trim()));
  const changedWeights = countSizes.filter(
    (s) => (weights[s.id] ?? '').trim() !== s.approxNetGrams,
  );
  const canApprove = valuesChanged || nutrition?.status === 'draft';
  const canSave = valuesChanged || changedWeights.length > 0;

  const submit = (approve: boolean) => {
    setError(null);
    startTransition(async () => {
      const result = await saveProductNutrition({
        productId,
        expectedVersion: nutrition?.version ?? null,
        source,
        ifctCode: source === 'ifct_2017' ? (food?.code ?? null) : null,
        values:
          source === 'supplier_label'
            ? Object.fromEntries(NUTRIENT_KEYS.map((key) => [key, label[key].trim()]))
            : null,
        saveValues: valuesChanged,
        approve,
        weights: changedWeights.map((s) => ({
          skuId: s.id,
          expectedVersion: s.version,
          grams: (weights[s.id] ?? '').trim() === '' ? null : (weights[s.id] ?? '').trim(),
        })),
        reason,
      });
      if (result.ok) {
        setOpen(false);
        router.refresh();
        return;
      }
      const fields = Object.fromEntries(
        (result.error.fieldErrors ?? []).map((f) => [f.field, f.message]),
      );
      setErrors(fields);
      setError(Object.keys(fields).length ? null : result.error.message);
    });
  };

  const valueRow = (key: NutrientKey) => (
    <tr key={key} className="border-b border-line last:border-b-0">
      <td className="px-3 py-2 text-ink">
        {LABELS[key]}
        {source === 'supplier_label' && LABEL_REQUIRED.includes(key) ? (
          <span className="text-brand-deep"> *</span>
        ) : null}
      </td>
      <td className="px-3 py-2 text-right text-ink">
        {source === 'ifct_2017' ? (
          food ? (
            key === 'energyKcal' ? (
              `${food.energyKj} kJ`
            ) : (
              exact(key, food.per100g[key])
            )
          ) : (
            '—'
          )
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <input
              aria-label={`${LABELS[key]} (${NUTRIENTS[key].unit} per 100 g)`}
              inputMode="decimal"
              className={cx(inputClass, 'h-8 w-24 text-right')}
              value={label[key]}
              aria-invalid={errors[key] ? true : undefined}
              onChange={(event) => setLabel((v) => ({ ...v, [key]: event.target.value }))}
            />
            <span className="w-7 text-left text-xs text-ink-3">{NUTRIENTS[key].unit}</span>
          </span>
        )}
      </td>
      <td className="px-3 py-2 text-right font-semibold text-ink">
        {current ? show(key, current[key]) : '—'}
      </td>
    </tr>
  );

  return (
    <>
      <button
        type="button"
        onClick={openDrawer}
        aria-label={`Edit nutrition for ${productName}`}
        className="flex size-8 items-center justify-center rounded-lg text-ink-2 hover:bg-surface hover:text-ink"
      >
        <Icon name="pencil" size={16} />
      </button>
      <Drawer
        title={`Nutrition · ${productName}`}
        description={nutrition?.statusLine ?? 'No values yet'}
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <>
            <button
              type="button"
              disabled={pending || !canSave}
              onClick={() => submit(false)}
              className={buttonClass('secondary')}
            >
              Save draft
            </button>
            <button
              type="button"
              disabled={pending || !canApprove}
              aria-busy={pending}
              onClick={() => submit(true)}
              className={buttonClass('primary')}
            >
              <Icon name="check" size={16} />
              {pending ? 'Saving…' : 'Approve values'}
            </button>
          </>
        }
      >
        <div role="radiogroup" aria-label="Source" className="flex gap-2">
          {(
            [
              ['ifct_2017', 'IFCT 2017'],
              ['supplier_label', 'Supplier label'],
            ] as const
          ).map(([value, text]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={source === value}
              onClick={() => setSource(value)}
              className={cx(
                'h-8 rounded-full border px-3 text-[12.5px] font-semibold',
                source === value
                  ? 'border-ink bg-ink text-white'
                  : 'border-line-2 bg-white text-ink-2 hover:text-ink',
              )}
            >
              {text}
            </button>
          ))}
        </div>

        {source === 'ifct_2017' ? (
          <Field label="IFCT food" htmlFor={`ifct-${productId}`} error={errors.ifctCode} required>
            <div className="relative">
              <Icon
                name="search"
                size={16}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3"
              />
              <input
                id={`ifct-${productId}`}
                className={cx(inputClass, 'pl-9')}
                value={query}
                placeholder="Search IFCT foods by name, code or local name"
                onChange={(event) => search(event.target.value)}
              />
            </div>
            <div
              role="radiogroup"
              aria-label="Search results"
              aria-busy={searching}
              className="mt-2 overflow-hidden rounded-xl border border-line"
            >
              {results.length === 0 ? (
                <p className="px-3 py-2.5 text-xs text-ink-3">
                  {query.trim().length < 2 ? 'Type at least 2 letters.' : 'No IFCT food matches.'}
                </p>
              ) : (
                results.map((option) => {
                  const on = food?.code === option.code;
                  return (
                    <button
                      key={option.code}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setFood(option)}
                      className={cx(
                        'flex w-full items-center gap-3 border-b border-line px-3 py-2.5 text-left last:border-b-0',
                        on ? 'bg-tint' : 'bg-white hover:bg-surface',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cx(
                          'size-[18px] shrink-0 rounded-full border-2',
                          on ? 'border-[6px] border-brand bg-white' : 'border-line-2',
                        )}
                      />
                      <span className="min-w-0">
                        <span className="block text-[13px] font-semibold text-ink">
                          {option.name}
                          <span className="ml-1.5 font-mono text-[11px] font-normal text-ink-3">
                            {option.code}
                          </span>
                        </span>
                        <span className="block text-[11.5px] text-ink-2">
                          {option.foodGroup}
                          {option.localNames ? ` · ${option.localNames}` : ''}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </Field>
        ) : (
          <Alert tone="info">
            For foods not in IFCT (milk, curd): type the values per 100 g from the supplier&apos;s
            label. Energy, protein, fat and carbohydrate are required.
          </Alert>
        )}

        <div>
          <p className="mb-2 text-xs font-medium text-ink-2">
            Values per 100 g (edible part) · shown to customers for the size they pick
          </p>
          <div className="overflow-hidden rounded-xl border border-line">
            <table className="w-full text-[13px]">
              <caption className="sr-only">Nutrient values per 100 g</caption>
              <thead>
                <tr className="border-b border-line bg-head text-[11px] font-semibold tracking-[0.6px] text-ink-3 uppercase">
                  <th scope="col" className="px-3 py-2 text-left">
                    Nutrient
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    {source === 'ifct_2017' ? 'IFCT 2017' : 'Label'}
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    In the app
                  </th>
                </tr>
              </thead>
              <tbody>{FIRST.map(valueRow)}</tbody>
            </table>
          </div>
          <details className="mt-2">
            <summary className="cursor-pointer text-[12px] font-semibold text-brand-deep">
              {MORE.length} more values: folate, β-carotene, magnesium, potassium, vitamin B12
            </summary>
            <div className="mt-2 overflow-hidden rounded-xl border border-line">
              <table className="w-full text-[13px]">
                <caption className="sr-only">More nutrient values per 100 g</caption>
                <tbody>{MORE.map(valueRow)}</tbody>
              </table>
            </div>
          </details>
          {source === 'ifct_2017' ? (
            <p className="mt-1.5 text-[11.5px] text-ink-3">
              Energy is converted from kJ (kJ ÷ 4.184). IFCT 2017 has no vitamin B12.
            </p>
          ) : null}
        </div>

        {countSizes.map((size) => (
          <Field
            key={size.id}
            label={`Weight of “${size.label}” (grams)`}
            htmlFor={`weight-${size.id}`}
            error={errors[`weight-${size.id}`]}
            hint={
              liquid
                ? 'The weight of the milk in one bottle, which scales the values. Weigh a few and enter the average.'
                : 'Used to scale values for sizes sold by piece or bunch. Weigh a few and enter the average.'
            }
          >
            <input
              id={`weight-${size.id}`}
              inputMode="decimal"
              className={inputClass}
              value={weights[size.id] ?? ''}
              placeholder="No weight yet"
              aria-invalid={errors[`weight-${size.id}`] ? true : undefined}
              onChange={(event) => setWeights((w) => ({ ...w, [size.id]: event.target.value }))}
            />
          </Field>
        ))}

        <div>
          <p className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs font-medium text-ink-2">
            Highlights in the app
            {HIGHLIGHT_RULE_STATUS === 'dev' ? (
              <Badge dot={false}>DEV rule (ADR-0020)</Badge>
            ) : null}
          </p>
          {current ? (
            <HighlightChips
              per100g={current}
              sentence
              liquid={liquid}
              density={
                liquid
                  ? gramsPerMl(
                      countSizes.map((size) => ({
                        volumeMl: size.volumeMl ?? 0,
                        netGrams: (weights[size.id] ?? '').trim() || null,
                      })),
                    )
                  : null
              }
            />
          ) : (
            <span>—</span>
          )}
          {liquid ? (
            <p className="mt-1.5 text-[11.5px] text-ink-3">
              Milk uses the conditions per 100 ml, from the bottle weights.
            </p>
          ) : null}
        </div>

        <Field label="Reason" htmlFor={`reason-${productId}`} error={errors.reason} required>
          <input
            id={`reason-${productId}`}
            className={inputClass}
            value={reason}
            placeholder="For example: checked against the IFCT 2017 PDF"
            aria-invalid={errors.reason ? true : undefined}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
        {error ? <Alert tone="danger">{error}</Alert> : null}
      </Drawer>
    </>
  );
}
