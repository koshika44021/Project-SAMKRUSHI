import {
  AGE_GROUP_LABELS,
  AGE_GROUPS,
  APPROVED_NUTRITION_TARGETS,
  ageGroupSchema,
  HIGHLIGHT_RULE_STATUS,
  NUTRITION_DISCLAIMER,
} from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { Icon } from '@/components/ui/icons';
import { SettingRow } from '@/components/ui/marks';
import { Alert, Badge, buttonClass, Card, Note, Table, Th } from '@/components/ui/primitives';
import { can, requireCapability } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { TargetRow, type TargetRowData } from './nutrition-forms';

export const metadata: Metadata = { title: 'Nutrition targets' };

const loadedFormat = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'Asia/Kolkata',
});

/**
 * Settings › Nutrition targets (ADR-0021 §7; design m2-admin 29): the daily
 * amounts per age group that packs and milk suggest from, the highlight rule
 * and the IFCT data. super_admin and operations edit the amounts with a reason.
 */
export default async function NutritionTargetsPage() {
  const session = await requireCapability('managePackSettings');
  const supabase = await createSupabaseServerClient();
  const [targets, latest] = await Promise.all([
    supabase.from('nutrition_targets').select('age_group, vegetables_g, fruit_g, milk_ml, version'),
    supabase
      .from('ifct_foods')
      .select('loaded_at')
      .order('loaded_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const rows: TargetRowData[] = AGE_GROUPS.flatMap((group) => {
    const row = (targets.data ?? []).find(
      (t) => ageGroupSchema.safeParse(t.age_group).data === group,
    );
    if (!row) return [];
    const approved = APPROVED_NUTRITION_TARGETS[group];
    return [
      {
        ageGroup: group,
        label: AGE_GROUP_LABELS[group].label,
        years: AGE_GROUP_LABELS[group].years.toLowerCase(),
        vegetablesG: row.vegetables_g,
        fruitG: row.fruit_g,
        milkMl: row.milk_ml,
        version: row.version,
        approved:
          row.vegetables_g === approved.vegetablesG &&
          row.fruit_g === approved.fruitG &&
          row.milk_ml === approved.milkMl,
      },
    ];
  });
  const milk = (group: (typeof AGE_GROUPS)[number]) =>
    rows.find((r) => r.ageGroup === group)?.milkMl ?? 0;
  // The design's sample family: 2 adults, 1 teen and 1 child.
  const sampleLitres = (2 * milk('adult') + milk('teen') + milk('child')) / 1000;

  return (
    <>
      {targets.error ? (
        <Alert tone="danger">Nutrition targets could not be loaded. Reload the page.</Alert>
      ) : null}

      <Card
        flush
        title="Daily amounts by age group"
        description="Per person per day, from the ICMR–NIN summary you shared. Packs suggest vegetables and fruit; milk bookings suggest milk."
        actions={
          can(session, 'viewAudit') ? (
            <Link
              href={'/audit?entity=nutrition_targets' as Route}
              className={buttonClass('secondary', undefined, 'sm')}
            >
              <Icon name="history" size={16} />
              History
            </Link>
          ) : null
        }
        testId="nutrition-targets"
      >
        <Table caption="Daily amounts by age group" bare>
          <thead>
            <tr>
              <Th>Age group</Th>
              <Th className="text-right">Vegetables</Th>
              <Th className="text-right">Fruit</Th>
              <Th className="text-right">Milk</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <TargetRow key={`${row.ageGroup}-${row.version}`} row={row} />
            ))}
          </tbody>
        </Table>
        <div className="flex flex-col gap-2 border-t border-line px-[18px] pt-3 pb-4">
          <Note>
            Age groups start at 1 year, and every child counts the same amount (decisions 87, 91,
            92).
          </Note>
          <Note>
            Milk suggestions add up each member&apos;s amount (decision 89). For 2 adults, 1 teen
            and 1 child that is {sampleLitres.toLocaleString('en-IN')} L a day. Book milk offers the
            closest bookings with one bottle size (decision 93).
          </Note>
        </div>
      </Card>

      <Card flush title="Nutrient highlights" description="“High in …” labels in the app">
        <SettingRow
          title="Rule"
          help="FSSAI Schedule I nutrition-claim thresholds until the founders approve the numbers (decision 96)"
          value={
            HIGHLIGHT_RULE_STATUS === 'dev' ? (
              <Badge tone="warning">DEV</Badge>
            ) : (
              <Badge tone="success">Approved</Badge>
            )
          }
        />
        <SettingRow
          title="Arrows"
          help="A green double arrow up marks “High in” (decisions 84, 88); there are no “Low in” labels (decision 98)"
          value={<Icon name="chevronsUp" size={18} className="text-up" label="High in" />}
        />
        <SettingRow
          title="Shown on"
          help="Every product card, product row and product detail in the app"
          value="App"
        />
      </Card>

      <Card
        flush
        title="IFCT 2017 data"
        description="Indian Food Composition Tables, ICMR–National Institute of Nutrition"
      >
        <SettingRow
          title="Dataset"
          help="Community digitisation, checked against the official PDF"
          value={
            latest.data?.loaded_at
              ? `Loaded ${loadedFormat.format(new Date(latest.data.loaded_at))}`
              : 'Not loaded'
          }
        />
        <SettingRow
          title="NIN permission"
          help="The founders get it, with all clearances, before launch (decisions 69, 90)"
          value={<Badge tone="warning">Pending</Badge>}
        />
        <SettingRow
          title="Disclaimer text"
          help={`“${NUTRITION_DISCLAIMER}” Shown with every value (decision 99).`}
          value={<Badge tone="success">Approved</Badge>}
        />
      </Card>
    </>
  );
}
