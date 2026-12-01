import { Lock, Sun } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useDelivery } from '@/features/data/use-delivery';
import { dateParts, dayLabel, slotLong, timeIst } from '@/lib/format';
import { useLocationStore } from '@/store/location-store';
import { colors, radius } from '@/theme/tokens';
import { Sheet } from './blocks';
import { Button, Icon, T } from './ui';

/**
 * Choose delivery slot (design 13). Dates, windows and state (available /
 * full / closed) come from the server; the choice is only a preference until
 * checkout reserves it (Phase 6).
 */
export function SlotSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { date, slots } = useDelivery();
  const days = slots.data?.days ?? [];
  const day = days.find((d) => d.date === date) ?? days[0];
  const cutoff =
    day?.slots.find((s) => s.state === 'available')?.cutoffAt ?? day?.slots[0]?.cutoffAt;
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Choose delivery slot"
      subtitle={cutoff ? `Order by ${timeIst(cutoff)} the day before delivery` : undefined}
    >
      {/* Mounted per opening, so the selection starts from the current choice. */}
      {visible ? (
        <SlotPicker onClose={onClose} initialDate={date ?? days[0]?.date ?? null} />
      ) : null}
    </Sheet>
  );
}

function SlotPicker({ onClose, initialDate }: { onClose: () => void; initialDate: string | null }) {
  const { today, slots, slot } = useDelivery();
  const setSlot = useLocationStore((s) => s.setSlot);
  const days = slots.data?.days ?? [];
  const [selectedDate, setSelectedDate] = useState<string | null>(initialDate);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(slot?.id ?? null);
  const day = days.find((d) => d.date === selectedDate);
  const chosen = day?.slots.find((s) => s.id === selectedSlot && s.state === 'available');

  if (slots.isLoading) return <T color={colors.ink2}>Loading slots…</T>;
  if (days.length === 0) {
    return <T color={colors.ink2}>No delivery slots are open for your area right now.</T>;
  }
  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {days.slice(0, 7).map((d) => {
          const on = d.date === selectedDate;
          const open = d.slots.filter((s) => s.state === 'available').length;
          const p = dateParts(d.date);
          const label = dayLabel(d.date, today);
          return (
            <Pressable
              key={d.date}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => {
                setSelectedDate(d.date);
                setSelectedSlot(null);
              }}
              style={[styles.date, on ? styles.dateOn : null]}
            >
              <T size={12} weight="semibold" color={on ? colors.deep : colors.ink2}>
                {label === 'Today' || label === 'Tomorrow'
                  ? label.toUpperCase()
                  : p.weekday.toUpperCase()}
              </T>
              <T size={17} weight="bold">
                {p.day} {p.month}
              </T>
              <T size={11} color={colors.ink2}>
                {label === 'Tomorrow' || label === 'Today'
                  ? p.weekday
                  : `${open} ${open === 1 ? 'slot' : 'slots'}`}
              </T>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={{ gap: 10, marginTop: 14 }}>
        {(day?.slots ?? []).map((s) => {
          const available = s.state === 'available';
          const on = available && s.id === selectedSlot;
          return (
            <Pressable
              key={s.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: !available }}
              disabled={!available}
              onPress={() => setSelectedSlot(s.id)}
              style={[
                styles.slot,
                on ? styles.slotOn : null,
                !available ? { opacity: 0.55 } : null,
              ]}
              testID={`slot-${s.startsAt}`}
            >
              <Icon as={available ? Sun : Lock} size={20} color={on ? colors.deep : colors.ink} />
              <View style={{ flex: 1 }}>
                <T size={15} weight="semibold" color={available ? colors.ink : colors.ink3}>
                  {slotLong(s.startsAt, s.endsAt)}
                </T>
                <T size={12} color={colors.ink2}>
                  {s.state === 'full'
                    ? 'Fully booked'
                    : s.state === 'closed'
                      ? 'Closed for orders'
                      : 'Available'}
                </T>
              </View>
              <View style={[styles.radio, on ? styles.radioOn : null]}>
                {on ? <View style={styles.radioDot} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      <Button
        label="Confirm slot"
        disabled={!chosen || !day}
        style={{ marginTop: 16 }}
        onPress={() => {
          if (chosen && day) {
            setSlot({
              id: chosen.id,
              date: day.date,
              startsAt: chosen.startsAt,
              endsAt: chosen.endsAt,
            });
            onClose();
          }
        }}
        testID="confirm-slot"
      />
    </>
  );
}

const styles = StyleSheet.create({
  date: {
    width: 88,
    paddingVertical: 10,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.line,
    alignItems: 'center',
    backgroundColor: colors.pure,
  },
  dateOn: { borderColor: colors.orange, borderWidth: 2, backgroundColor: colors.tint },
  slot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: radius.xl,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.pure,
  },
  slotOn: { borderColor: colors.orange, borderWidth: 2, backgroundColor: colors.tint },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.orange, backgroundColor: colors.orange },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.pure },
});
