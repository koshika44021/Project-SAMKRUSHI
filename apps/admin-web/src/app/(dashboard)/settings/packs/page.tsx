import {
  dayPackCodeSchema,
  type PackReminderSetting,
  packReminderSettingSchema,
  packReminderText,
  type PackSuggestionsSetting,
  packSuggestionsSettingSchema,
} from '@samkrushi/shared';
import type { Metadata } from 'next';
import { z } from 'zod';
import { SettingRow, SwitchMark } from '@/components/ui/marks';
import { Alert, Card, Note, Table, Th } from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { formatClock } from '@/lib/format';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  type CategoryOption,
  PackTypeRow,
  type PackTypeRowData,
  ReminderControls,
  SuggestionsControl,
} from './packs-forms';

export const metadata: Metadata = { title: 'Packs' };

const settingsSchema = z.object({
  suggestions: z.object({ value: packSuggestionsSettingSchema, version: z.int() }),
  reminder: z.object({ value: packReminderSettingSchema, version: z.int() }),
});

/**
 * Settings › Packs (ADR-0021 §2, §7, §8; design m2-admin 28): the three pack
 * types, the pack reminder and the "Fill my pack" suggestions. super_admin and
 * operations change them with a reason; the database checks every value and
 * audits the change. There is no "Add pack type" (decision 103).
 */
export default async function PackSettingsPage() {
  await requireCapability('managePackSettings');
  const supabase = await createSupabaseServerClient();
  const [types, settings, categories] = await Promise.all([
    supabase
      .from('day_pack_types')
      .select('code, name, days, is_default, is_visible, suggestions_enabled, version')
      .order('display_order'),
    supabase.rpc('admin_get_pack_settings'),
    supabase
      .from('categories')
      .select('id, code, name, parent_id')
      .order('display_order')
      .order('name'),
  ]);
  const parsed = settingsSchema.safeParse(settings.data);
  const rows: PackTypeRowData[] = (types.data ?? []).flatMap((t) => {
    const code = dayPackCodeSchema.safeParse(t.code);
    return code.success
      ? [
          {
            code: code.data,
            name: t.name,
            days: t.days,
            isDefault: t.is_default,
            isVisible: t.is_visible,
            suggestionsEnabled: t.suggestions_enabled,
            version: t.version,
          },
        ]
      : [];
  });
  const defaultName = rows.find((t) => t.isDefault)?.name ?? '3-day pack';

  // Groups first, each followed by its categories (as in the app's Categories tab).
  const all = categories.data ?? [];
  const options: CategoryOption[] = all
    .filter((c) => c.parent_id === null)
    .flatMap((group) => [
      { code: group.code, name: group.name, groupName: null },
      ...all
        .filter((c) => c.parent_id === group.id)
        .map((c) => ({ code: c.code, name: c.name, groupName: group.name })),
    ]);
  const nameOf = (code: string) => all.find((c) => c.code === code)?.name ?? code;

  return (
    <>
      {types.error || !parsed.success ? (
        <Alert tone="danger">Pack settings could not be loaded. Reload the page.</Alert>
      ) : null}

      <Card
        flush
        title="Pack types"
        description="Customers choose one of these on Home. Each pack is one delivery."
        testId="pack-types"
      >
        <Table caption="Pack types" bare>
          <thead>
            <tr>
              <Th>Pack</Th>
              <Th className="text-right">Days</Th>
              <Th>Default</Th>
              <Th>Shown in the app</Th>
              <Th>Price</Th>
              <Th>Suggestions</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {rows.map((type) => (
              <PackTypeRow key={`${type.code}-${type.version}`} type={type} />
            ))}
          </tbody>
        </Table>
      </Card>

      {parsed.success ? (
        <>
          <ReminderCard
            value={parsed.data.reminder.value}
            version={parsed.data.reminder.version}
            defaultName={defaultName}
          />
          <SuggestionsCard
            value={parsed.data.suggestions.value}
            version={parsed.data.suggestions.version}
            options={options}
            nameOf={nameOf}
          />
        </>
      ) : null}

      <Note>
        Pack pricing rules (fixed price, discounts, minimum or maximum) are open decisions. For now
        a pack costs the sum of its items.
      </Note>
    </>
  );
}

function ReminderCard({
  value,
  version,
  defaultName,
}: {
  value: PackReminderSetting;
  version: number;
  defaultName: string;
}) {
  return (
    <Card
      flush
      title="Pack reminder"
      description="One push notification when a pack’s days are over (decision 68)"
      testId="pack-reminder"
    >
      <SettingRow
        title="Send on"
        help="The morning of the pack’s last day"
        value={<span data-testid="reminder-time">{formatClock(value.sendAt)}</span>}
        action={
          <ReminderControls key={`time-${version}`} value={value} version={version} part="time" />
        }
      />
      <SettingRow
        title="Message"
        help={
          <span data-testid="reminder-title">“{packReminderText(value.title, defaultName)}”</span>
        }
        value="Edit text"
        action={
          <ReminderControls key={`text-${version}`} value={value} version={version} part="text" />
        }
      />
      <SettingRow title="Sent to" help="Customers who allowed notifications" value="Push only" />
    </Card>
  );
}

function SuggestionsCard({
  value,
  version,
  options,
  nameOf,
}: {
  value: PackSuggestionsSetting;
  version: number;
  options: CategoryOption[];
  nameOf: (code: string) => string;
}) {
  const groups = [...value.vegetableCategoryCodes, ...value.fruitCategoryCodes].map(nameOf);
  const missing = !value.vegetableCategoryCodes.length || !value.fruitCategoryCodes.length;
  return (
    <Card
      flush
      title="“Fill my pack” suggestions"
      description="Nutrition targets × family members × pack days"
      testId="pack-suggestions"
    >
      <SettingRow
        title="Coverage meter"
        help="Vegetables and fruit in grams, on Home and in My packs"
        value={
          <SuggestionsControl
            key={`meter-${version}`}
            value={value}
            version={version}
            options={options}
            part="meter"
          >
            <SwitchMark on={value.meterEnabled} />
          </SuggestionsControl>
        }
      />
      <SettingRow
        title="“Fill my pack”"
        help="Adds suggested items; the customer can untick any of them"
        value={
          <SuggestionsControl
            key={`fill-${version}`}
            value={value}
            version={version}
            options={options}
            part="fill"
          >
            <SwitchMark on={value.fillEnabled} />
          </SuggestionsControl>
        }
      />
      <SettingRow
        title="Items it may suggest"
        help="In stock for the delivery date"
        value={
          <span data-testid="suggestion-groups">
            {groups.length ? groups.join(', ') : 'None yet'}
          </span>
        }
        action={
          <SuggestionsControl
            key={`groups-${version}`}
            value={value}
            version={version}
            options={options}
            part="groups"
          />
        }
      />
      {missing ? (
        <div className="border-t border-line px-[18px] py-3">
          <Alert tone="warning">
            The meter and “Fill my pack” stay hidden in the app until both the vegetable and the
            fruit lists name a category. Set them when the launch catalog exists.
          </Alert>
        </div>
      ) : null}
    </Card>
  );
}
