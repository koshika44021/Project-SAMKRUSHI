import {
  ageGroupCountLabel,
  type CatalogProduct,
  DAY_PACK_NAMES,
  type DayPackCode,
  familyCounts,
  type FillSuggestion,
  type HouseholdMember,
} from '@samkrushi/shared';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Check, Info, Package, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  kg,
  type PackMeter,
  packShortName,
  usePackFill,
  usePackMeter,
  usePackSummaries,
} from '@/features/data/use-packs';
import { rupees } from '@/lib/format';
import { isPhoto, resolveImageUrl } from '@/lib/images';
import { useCartStore } from '@/store/cart-store';
import { colors, radius } from '@/theme/tokens';
import { Sheet } from './blocks';
import { RowNutrition } from './nutrition';
import { Button, Icon, T } from './ui';

/**
 * Packs in the app (ADR-0021 §5; designs m2-app 05, 08, 09 and 10): the pack
 * selector, the coverage meter, "Fill my pack" and the pack chooser.
 */

/** "2 adults, 1 teen, 1 child": the members who count towards a pack. */
export function familySummary(members: readonly Pick<HouseholdMember, 'ageGroup'>[]): string {
  const counts = familyCounts(members);
  return (['adult', 'teen', 'child'] as const)
    .filter((group) => counts[group] > 0)
    .map((group) => ageGroupCountLabel(group, counts[group]))
    .join(', ');
}

/** "500 g", "1.5 kg". */
function weight(grams: number): string {
  return grams >= 1000 ? `${kg(grams)} kg` : `${Math.round(grams)} g`;
}

/** What a suggestion adds: "2 bunches" style labels come from the size itself. */
export function suggestionQuantity(item: Pick<FillSuggestion, 'quantity' | 'grams' | 'sku'>) {
  if (item.quantity === 1) return item.sku.label;
  return item.sku.netGramsApprox || !(item.grams > 0)
    ? `${item.quantity} × ${item.sku.label}`
    : `${weight(item.grams)} · ${item.quantity} × ${item.sku.label}`;
}

/** The orange tick box of the designs (`.ckb`). */
export function Checkbox({ on }: { on: boolean }) {
  return (
    <View style={[styles.ckb, on ? styles.ckbOn : null]}>
      {on ? <Icon as={Check} size={13} color={colors.pure} strokeWidth={3.2} /> : null}
    </View>
  );
}

/** A product tile for rows (cut-out or full-bleed photo). */
export function Thumb({ url, size = 46 }: { url: string | null | undefined; size?: number }) {
  const photo = isPhoto(url ?? null);
  return (
    <View style={[styles.thumb, { width: size, height: size }]}>
      {url ? (
        <Image
          source={{ uri: url }}
          style={photo ? styles.fill : { width: size * 0.78, height: size * 0.78 }}
          contentFit={photo ? 'cover' : 'contain'}
        />
      ) : null}
    </View>
  );
}

/** Pack selector under the search bar (design 05): items go into the selected pack. */
export function PackSelector() {
  const { types, selected, summary } = usePackSummaries();
  const select = useCartStore((s) => s.select);
  if (types.length === 0) return null;
  return (
    <View style={styles.selector}>
      {types.map((type) => {
        const on = type.code === selected;
        const { items, estimatePaise } = summary(type.code);
        const detail =
          items === 0
            ? '0 items'
            : `${items} ${items === 1 ? 'item' : 'items'} · ${rupees(estimatePaise)}`;
        return (
          <Pressable
            key={type.code}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${type.name}, ${detail}`}
            onPress={() => select(type.code)}
            style={[styles.option, on ? styles.optionOn : null]}
            testID={`pack-option-${type.code}`}
          >
            <T size={13} weight="bold" color={on ? colors.pure : colors.ink}>
              {packShortName(type.days)}
            </T>
            <T
              size={10}
              weight="medium"
              color={on ? 'rgba(255,255,255,0.92)' : colors.ink2}
              numberOfLines={1}
            >
              {detail}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Vegetables and fruit against the family's target, in kg (designs 05 and 09). */
export function MeterBars({ meter }: { meter: PackMeter }) {
  if (!meter.target) return null;
  const rows = [
    {
      key: 'vegetables',
      label: 'Vegetables',
      have: meter.coverage.vegetablesG,
      want: meter.target.vegetablesG,
    },
    { key: 'fruit', label: 'Fruit', have: meter.coverage.fruitG, want: meter.target.fruitG },
  ];
  return (
    <View style={styles.meters}>
      {rows.map((row) => {
        const pct = row.want > 0 ? Math.min(100, Math.round((row.have / row.want) * 100)) : 100;
        return (
          <View key={row.key} style={{ flex: 1 }} testID={`meter-${row.key}`}>
            <View style={styles.meterHead}>
              <T size={10.5} color={colors.ink2}>
                {row.label}
              </T>
              <T size={10.5} color={colors.ink2}>
                <T size={10.5} weight="bold">
                  {kg(row.have)}
                </T>
                {` / ${kg(row.want)} kg`}
              </T>
            </View>
            <View style={styles.bar}>
              <View style={[styles.barFill, { width: `${pct}%` }]} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function FillButton({ onPress, testID }: { onPress: () => void; testID?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={6}
      style={styles.fillBtn}
      testID={testID}
    >
      <Icon as={Sparkles} size={12} color={colors.deep} strokeWidth={2.2} />
      <T size={11.5} weight="bold" color={colors.deep}>
        Fill my pack
      </T>
    </Pressable>
  );
}

/** Without members with an age group there is no target: ask for the family (M2 spec §5.6). */
function FamilyPrompt() {
  return (
    <View style={styles.prompt}>
      <T size={10.5} color={colors.ink2} style={{ flex: 1 }}>
        Add your family to see how much of their vegetables and fruit this pack covers.
      </T>
      <Pressable
        accessibilityRole="button"
        hitSlop={8}
        onPress={() => router.push('/(tabs)/family')}
        style={styles.fillBtn}
        testID="pack-add-family"
      >
        <T size={11.5} weight="bold" color={colors.deep}>
          Add family
        </T>
      </Pressable>
    </View>
  );
}

/** Home's strip (design 05): the pack items go into, the family meter and "Fill my pack". */
export function PackStrip({ onFill }: { onFill: () => void }) {
  const { selected, name } = usePackSummaries();
  const meter = usePackMeter(selected);
  const members = meter.target?.members ?? 0;
  return (
    <View style={styles.strip} testID="pack-strip">
      <View style={styles.stripTop}>
        <View style={styles.stripText}>
          <Icon as={Package} size={13} color={colors.deep} strokeWidth={2.2} />
          <T size={11.5} style={{ flexShrink: 1 }}>
            {'Adding to your '}
            <T size={11.5} weight="bold">
              {name(selected)}
            </T>
            {members > 0 ? ` · family of ${members}` : ''}
          </T>
        </View>
        {meter.fillEnabled && meter.hasGap ? (
          <FillButton onPress={onFill} testID="home-fill" />
        ) : null}
      </View>
      {meter.available ? (
        meter.target ? (
          <View style={{ marginTop: 6 }}>
            <MeterBars meter={meter} />
          </View>
        ) : (
          <FamilyPrompt />
        )
      ) : null}
    </View>
  );
}

/** The meter box inside a pack card on My packs (design 09). */
export function PackMeterBox({ packType, onFill }: { packType: DayPackCode; onFill: () => void }) {
  const meter = usePackMeter(packType);
  if (!meter.available) return null;
  return (
    <View style={styles.box} testID={`pack-meter-${packType}`}>
      {meter.target ? (
        <>
          <MeterBars meter={meter} />
          <View style={styles.boxFoot}>
            <T size={10.5} color={colors.ink2} style={{ flex: 1 }}>
              {`Suggested for your family for ${meter.type?.days ?? ''} days`}
            </T>
            {meter.fillEnabled && meter.hasGap ? (
              <FillButton onPress={onFill} testID={`pack-fill-${packType}`} />
            ) : null}
          </View>
        </>
      ) : (
        <FamilyPrompt />
      )}
    </View>
  );
}

/** "Adding to your 3-day pack · 6 items · Change" (design 08) opens this. */
export function PackChooserSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { types, selected, summary } = usePackSummaries();
  const select = useCartStore((s) => s.select);
  return (
    <Sheet
      compact
      visible={visible}
      onClose={onClose}
      title="Choose a pack"
      subtitle="Items you add go into this pack"
    >
      <View style={{ gap: 8, marginBottom: 6 }}>
        {types.map((type) => {
          const on = type.code === selected;
          const { items, estimatePaise } = summary(type.code);
          return (
            <Pressable
              key={type.code}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => {
                select(type.code);
                onClose();
              }}
              style={[styles.choice, on ? styles.choiceOn : null]}
              testID={`choose-pack-${type.code}`}
            >
              <View style={styles.ibox}>
                <Icon as={Package} size={16} color={colors.deep} />
              </View>
              <View style={{ flex: 1 }}>
                <T size={13.5} weight="semibold">
                  {type.name}
                </T>
                <T size={11.5} color={colors.ink2}>
                  {items
                    ? `${items} ${items === 1 ? 'item' : 'items'} · ${rupees(estimatePaise)}`
                    : 'No items yet'}
                </T>
              </View>
              <View style={[styles.radio, on ? styles.radioOn : null]} />
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

function GapTile({
  label,
  have,
  want,
  testID,
}: {
  label: string;
  have: number;
  want: number;
  testID: string;
}) {
  const gap = want - have;
  return (
    <View style={styles.gap} testID={testID}>
      <T size={10.5} weight="medium" color={colors.ink2}>
        {label}
      </T>
      <T size={16} weight="bold" style={{ lineHeight: 20 }}>
        {gap > 0 ? `+${gap < 100 ? `${Math.round(gap)} g` : `${kg(gap)} kg`}` : 'Covered'}
      </T>
      <T size={10.5} weight="medium" color={colors.ink2}>
        {`to reach ${kg(want)} kg`}
      </T>
    </View>
  );
}

function SuggestionRow({
  item,
  on,
  product,
  first,
  onToggle,
}: {
  item: FillSuggestion;
  on: boolean;
  product: CatalogProduct | undefined;
  first: boolean;
  onToggle: () => void;
}) {
  const quantity = suggestionQuantity(item);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${item.productName}, ${quantity}, ${rupees(item.pricePaise)}`}
      onPress={onToggle}
      style={[styles.row, first ? null : styles.rowRule]}
      testID={`fill-item-${product?.productCode ?? item.productId}`}
    >
      <Checkbox on={on} />
      <Thumb url={resolveImageUrl(product?.images[0]?.url)} size={40} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={13} weight="medium" numberOfLines={1}>
          {item.productName}
        </T>
        <T size={11} color={colors.ink2} numberOfLines={1}>
          {quantity}
        </T>
        {product ? (
          <RowNutrition product={product} sku={item.sku} quantity={item.quantity} />
        ) : null}
      </View>
      <T size={13} weight="bold">
        {rupees(item.pricePaise)}
      </T>
    </Pressable>
  );
}

/**
 * "Fill your 3-day pack" (design 10; decision 100): the gaps to the family's
 * target and the suggested items, ticked until the gaps close. The customer
 * unticks what they don't want; the rest goes into the pack.
 */
export function FillPackSheet({
  packType,
  visible,
  onClose,
}: {
  packType: DayPackCode;
  visible: boolean;
  onClose: () => void;
}) {
  const fill = usePackFill(packType, visible);
  const add = useCartStore((s) => s.add);
  // The customer's ticks and unticks; the suggestion's own tick otherwise.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const close = () => {
    setToggled({});
    onClose();
  };

  const { meter } = fill;
  const target = meter.target;
  const name = meter.type?.name ?? DAY_PACK_NAMES[packType];
  const items = fill.suggestions.map((item) => ({
    item,
    on: toggled[item.productId] ?? item.ticked,
  }));
  const chosen = items.filter((i) => i.on).map((i) => i.item);
  const total = chosen.reduce((sum, i) => sum + i.pricePaise, 0);

  const confirm = () => {
    for (const item of chosen) {
      const product = fill.products.get(item.productId);
      add({
        sku: item.sku,
        productId: item.productId,
        productName: item.productName,
        imageUrl: resolveImageUrl(product?.images[0]?.url),
        quantity: item.quantity,
        packType,
      });
    }
    close();
  };

  return (
    <Sheet
      compact
      visible={visible}
      onClose={close}
      title={`Fill your ${name}`}
      subtitle={
        target
          ? `For ${target.members} ${target.members === 1 ? 'member' : 'members'}: ${familySummary(meter.members)}`
          : undefined
      }
      footer={
        <Button
          compact
          label={
            chosen.length
              ? `Add ${chosen.length} ${chosen.length === 1 ? 'item' : 'items'} · ${rupees(total)}`
              : 'Tick an item to add'
          }
          disabled={chosen.length === 0}
          onPress={confirm}
          testID="fill-add"
        />
      }
    >
      {target ? (
        <View style={styles.gaps}>
          <GapTile
            label="Vegetables"
            have={meter.coverage.vegetablesG}
            want={target.vegetablesG}
            testID="fill-gap-vegetables"
          />
          <GapTile
            label="Fruit"
            have={meter.coverage.fruitG}
            want={target.fruitG}
            testID="fill-gap-fruit"
          />
        </View>
      ) : null}
      <T size={12.5} weight="semibold" style={{ marginTop: 10 }}>
        We&apos;ll add
      </T>
      {fill.loading ? (
        <ActivityIndicator color={colors.orange} style={{ marginVertical: 24 }} />
      ) : items.length === 0 ? (
        <T size={12} color={colors.ink2} style={{ marginVertical: 12 }}>
          {fill.failed
            ? "We couldn't load suggestions. Please try again."
            : 'Nothing to suggest for this delivery date.'}
        </T>
      ) : (
        <ScrollView style={{ flexGrow: 0 }} testID="fill-list">
          {items.map(({ item, on }, index) => (
            <SuggestionRow
              key={item.productId}
              item={item}
              on={on}
              product={fill.products.get(item.productId)}
              first={index === 0}
              onToggle={() => setToggled((t) => ({ ...t, [item.productId]: !on }))}
            />
          ))}
        </ScrollView>
      )}
      <View style={styles.note}>
        <Icon as={Info} size={13} color={colors.ink3} />
        <T size={11} color={colors.ink2} style={{ flex: 1, lineHeight: 16 }}>
          {`NIN reference amounts per person per day × ${meter.type?.days ?? ''} days. Untick anything you don't want; you can change quantities after adding.`}
        </T>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  thumb: {
    borderRadius: 11,
    backgroundColor: colors.tint,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ckb: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: 'rgba(0,0,0,0.25)',
    backgroundColor: colors.pure,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ckbOn: { backgroundColor: colors.orange, borderWidth: 0 },
  selector: { flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingTop: 8 },
  option: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.pure,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionOn: {
    backgroundColor: colors.orange,
    borderColor: colors.orange,
    shadowColor: colors.orange,
    shadowOpacity: 0.3,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  meters: { flexDirection: 'row', gap: 10 },
  meterHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 3 },
  bar: { height: 5, borderRadius: 5, backgroundColor: 'rgba(0,0,0,0.08)', overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 5, backgroundColor: colors.orange },
  fillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 26,
    paddingHorizontal: 9,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: colors.orange,
    backgroundColor: colors.pure,
  },
  prompt: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  strip: {
    marginHorizontal: 12,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: colors.tint,
    borderWidth: 1,
    borderColor: 'rgba(249,128,41,0.25)',
  },
  stripTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  stripText: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  box: {
    marginHorizontal: 14,
    marginBottom: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: colors.tint,
  },
  boxFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 6,
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.pure,
  },
  choiceOn: { borderColor: colors.orange, borderWidth: 2, backgroundColor: colors.tint },
  ibox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: 'rgba(0,0,0,0.25)',
  },
  radioOn: { borderWidth: 7, borderColor: colors.orange },
  gaps: { flexDirection: 'row', gap: 8 },
  gap: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.pure,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  rowRule: { borderTopWidth: 1, borderTopColor: colors.line },
  note: { flexDirection: 'row', gap: 6, alignItems: 'flex-start', marginTop: 6 },
});
