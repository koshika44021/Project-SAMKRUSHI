'use client';

import type { AgeGroup } from '@samkrushi/shared';
import { type FormEvent, useState } from 'react';
import { Drawer } from '@/components/ui/client';
import { Icon } from '@/components/ui/icons';
import { Alert, Badge, buttonClass, Field, inputClass, Td } from '@/components/ui/primitives';
import { saveNutritionTarget } from '../packs/actions';
import { ReasonField, useSave } from '../packs/packs-forms';

export interface TargetRowData {
  ageGroup: AgeGroup;
  label: string;
  years: string;
  vegetablesG: number;
  fruitG: number;
  milkMl: number;
  version: number;
  approved: boolean;
}

type Amount = 'vegetablesG' | 'fruitG' | 'milkMl';
const AMOUNTS: { key: Amount; label: string; unit: string }[] = [
  { key: 'vegetablesG', label: 'Vegetables', unit: 'g' },
  { key: 'fruitG', label: 'Fruit', unit: 'g' },
  { key: 'milkMl', label: 'Milk', unit: 'ml' },
];

/**
 * One age group of "Daily amounts by age group" (design m2-admin 29): the
 * pencil opens the drawer; saving needs a reason (decisions 87, 89, 91).
 */
export function TargetRow({ row }: { row: TargetRowData }) {
  const { pending, errors, error, run, reset } = useSave([
    'vegetablesG',
    'fruitG',
    'milkMl',
    'reason',
  ]);
  const [open, setOpen] = useState(false);
  const initial = () => ({
    vegetablesG: String(row.vegetablesG),
    fruitG: String(row.fruitG),
    milkMl: String(row.milkMl),
    reason: '',
  });
  const [draft, setDraft] = useState(initial);
  const formId = `target-${row.ageGroup}`;
  const show = () => {
    reset();
    setDraft(initial());
    setOpen(true);
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    run(
      () => saveNutritionTarget({ ageGroup: row.ageGroup, expectedVersion: row.version, ...draft }),
      () => setOpen(false),
    );
  };
  return (
    <tr data-testid={`target-${row.ageGroup}`}>
      <Td>
        <span className="font-semibold">{row.label}</span>
        <span className="text-ink-2"> · {row.years}</span>
      </Td>
      {AMOUNTS.map((a) => (
        <Td key={a.key} className="text-right font-semibold tabular-nums">
          {row[a.key]} {a.unit}
        </Td>
      ))}
      <Td>
        {row.approved ? (
          <Badge tone="success">Approved</Badge>
        ) : (
          <Badge tone="warning">Needs founder approval</Badge>
        )}
      </Td>
      <Td>
        <div className="flex justify-end">
          <button
            type="button"
            aria-label={`Edit the daily amounts for ${row.label}`}
            onClick={show}
            className="flex size-8 items-center justify-center rounded-lg text-ink-2 hover:bg-surface hover:text-ink"
          >
            <Icon name="pencil" size={16} />
          </button>
        </div>
        <Drawer
          title={`Daily amounts · ${row.label}`}
          description={`${row.years}. Per person per day; the app multiplies by the family and the pack's days.`}
          open={open}
          onClose={() => setOpen(false)}
          footer={
            <>
              <button
                type="button"
                className={buttonClass('secondary')}
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                form={formId}
                disabled={pending}
                aria-busy={pending}
                className={buttonClass('primary')}
              >
                {pending ? 'Saving…' : 'Save amounts'}
              </button>
            </>
          }
        >
          <form id={formId} className="space-y-4" onSubmit={onSubmit}>
            <div className="grid grid-cols-3 gap-3">
              {AMOUNTS.map((a) => (
                <Field
                  key={a.key}
                  label={`${a.label} (${a.unit})`}
                  htmlFor={`${formId}-${a.key}`}
                  error={errors[a.key]}
                  required
                >
                  <input
                    id={`${formId}-${a.key}`}
                    className={inputClass}
                    inputMode="numeric"
                    value={draft[a.key]}
                    aria-invalid={errors[a.key] ? true : undefined}
                    onChange={(event) => setDraft((d) => ({ ...d, [a.key]: event.target.value }))}
                  />
                </Field>
              ))}
            </div>
            <Alert tone="info">
              Production values need the founders&apos; approval. The approved amounts come from
              their ICMR–NIN summary (decisions 87, 89, 91).
            </Alert>
            <ReasonField
              id={`${formId}-reason`}
              value={draft.reason}
              onChange={(reason) => setDraft((d) => ({ ...d, reason }))}
              error={errors.reason}
            />
            {error ? <Alert tone="danger">{error}</Alert> : null}
          </form>
        </Drawer>
      </Td>
    </tr>
  );
}
