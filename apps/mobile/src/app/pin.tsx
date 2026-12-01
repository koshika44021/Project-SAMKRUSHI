import {
  deliverySlotsDataSchema,
  PIN_CODE,
  type ServiceabilityData,
  serviceabilityDataSchema,
} from '@samkrushi/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Check, ChevronRight, Home, MapPin, Sun } from 'lucide-react-native';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Field, Logo } from '@/components/blocks';
import { Button, Card, Icon, IconBox, T } from '@/components/ui';
import { useSession } from '@/features/data/auth';
import { queryKeys, useAddresses, useAppConfig } from '@/features/data/queries';
import { ApiClientError, apiGet } from '@/lib/api';
import { dayLabel, slotLong } from '@/lib/format';
import { useLocationStore } from '@/store/location-store';
import { FocusStatusBar } from '@/components/focus-status-bar';
import { colors } from '@/theme/tokens';

const heroMarket = require('../../assets/images/photos/hero-market.jpg') as number;
const heroBasket = require('../../assets/images/photos/hero-veg-basket.jpg') as number;
const heroFarmer = require('../../assets/images/photos/hero-farmer.jpg') as number;

type NextDelivery = { date: string; startsAt: string; endsAt: string } | null;

function Hero({ image, height }: { image: number; height: number }) {
  return (
    <View style={{ height }}>
      <Image source={image} style={StyleSheet.absoluteFill} contentFit="cover" />
      <LinearGradient
        colors={['rgba(253,253,253,0)', 'rgba(253,253,253,0)', colors.white]}
        locations={[0, 0.6, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

/**
 * Serviceability (ANDROID §4.2, designs 02–04). Coverage comes only from the
 * server's PIN table. A serviceable result is stored as the delivery context.
 */
export default function PinCheck() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const applyServiceability = useLocationStore((s) => s.applyServiceability);
  const { session } = useSession();
  const addresses = useAddresses(Boolean(session));
  const config = useAppConfig();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<ServiceabilityData | null>(null);
  const [next, setNext] = useState<NextDelivery>(null);
  const today = config.data?.serverBusinessDate ?? null;

  const check = async (value: string) => {
    const clean = value.replace(/\s/g, '');
    if (!PIN_CODE.test(clean)) {
      setError('Enter a 6-digit PIN');
      return;
    }
    setError(null);
    setChecking(true);
    try {
      const data = await queryClient.fetchQuery({
        queryKey: queryKeys.serviceability(clean),
        queryFn: () => apiGet('get-serviceability', serviceabilityDataSchema, { pin: clean }),
        staleTime: 0,
      });
      if (data.result === 'invalid_pin') {
        setError('Enter a valid 6-digit PIN');
        return;
      }
      if (data.result === 'serviceable' && data.zone) {
        const slots = await apiGet('get-delivery-slots', deliverySlotsDataSchema, {
          zoneId: data.zone.id,
          days: '7',
        }).catch(() => null);
        const day = slots?.days.find((d) => d.slots.some((s) => s.state === 'available'));
        const slot = day?.slots.find((s) => s.state === 'available');
        setNext(
          day && slot ? { date: day.date, startsAt: slot.startsAt, endsAt: slot.endsAt } : null,
        );
      }
      setResult(data);
    } catch (e) {
      setError(
        e instanceof ApiClientError && e.code === 'NETWORK_ERROR'
          ? 'No connection. Check your network and try again.'
          : 'We could not check this PIN. Please try again.',
      );
    } finally {
      setChecking(false);
    }
  };

  // ------------------------------------------------------------ results
  if (result?.result === 'serviceable') {
    return (
      <View style={[styles.screen, { paddingBottom: insets.bottom + 12 }]} testID="pin-serviceable">
        <FocusStatusBar style="light" />
        <Hero image={heroBasket} height={330} />
        <View style={styles.resultBody}>
          <View style={styles.okRing}>
            <View style={styles.okDot}>
              <Icon as={Check} size={34} color={colors.pure} strokeWidth={3} />
            </View>
          </View>
          <T size={24} weight="bold" style={styles.center} accessibilityRole="header">
            Great news! We deliver here
          </T>
          <T size={14} color={colors.ink2} style={[styles.center, { marginTop: 6 }]}>
            {result.zone?.name} · {result.pin}
          </T>
          {next ? (
            <Card style={styles.nextCard}>
              <IconBox icon={Sun} size={44} />
              <View>
                <T size={12} color={colors.ink2}>
                  Next delivery
                </T>
                <T size={15} weight="bold">
                  {dayLabel(next.date, today)}, {slotLong(next.startsAt, next.endsAt)}
                </T>
              </View>
            </Card>
          ) : null}
        </View>
        <View style={{ paddingHorizontal: 16 }}>
          <Button
            label="Start shopping"
            trailing={<Icon as={ChevronRight} size={20} color={colors.pure} />}
            onPress={() => {
              applyServiceability(result);
              router.replace('/(tabs)');
            }}
            testID="start-shopping"
          />
        </View>
      </View>
    );
  }

  if (result && (result.result === 'not_serviceable' || result.result === 'suspended')) {
    const suspended = result.result === 'suspended';
    return (
      <View
        style={[styles.screen, { paddingBottom: insets.bottom + 12 }]}
        testID="pin-not-serviceable"
      >
        <FocusStatusBar style="light" />
        <Hero image={heroFarmer} height={330} />
        <View style={styles.resultBody}>
          <T size={24} weight="bold" style={styles.center} accessibilityRole="header">
            {suspended ? 'Deliveries are paused here' : "We're not in your area yet"}
          </T>
          <T
            size={14}
            color={colors.ink2}
            style={[styles.center, { marginTop: 8, lineHeight: 21 }]}
          >
            {suspended ? (
              (result.message ??
              'Deliveries to this area are paused for now. Please check back later.')
            ) : (
              <>
                We don&apos;t deliver to{' '}
                <T size={14} weight="bold">
                  {result.pin}
                </T>{' '}
                right now. We&apos;re adding new areas soon, so check back.
              </>
            )}
          </T>
        </View>
        <View style={{ paddingHorizontal: 16 }}>
          <Button
            label="Try another PIN code"
            variant="outline"
            onPress={() => {
              setResult(null);
              setPin('');
            }}
          />
        </View>
      </View>
    );
  }

  // --------------------------------------------------------------- entry
  const savedAddress = addresses.data?.find((a) => a.isDefault) ?? addresses.data?.[0];
  const ready = PIN_CODE.test(pin.replace(/\s/g, ''));
  return (
    <KeyboardAvoidingView style={styles.screen} behavior="height">
      <FocusStatusBar style="light" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
        <Hero image={heroMarket} height={290} />
        <View style={styles.entry}>
          <Logo width={150} />
          <T
            size={26}
            weight="bold"
            style={{ lineHeight: 32, marginTop: 14 }}
            accessibilityRole="header"
          >
            Fresh from farms{'\n'}to your doorstep
          </T>
          <T size={14} color={colors.ink2} style={{ marginTop: 8, lineHeight: 21 }}>
            Enter your area PIN code to see what we can deliver.
          </T>
          <Field
            label="PIN code"
            value={pin}
            onChangeText={(v) => {
              setPin(v.replace(/[^0-9]/g, '').slice(0, 6));
              setError(null);
            }}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="6-digit PIN"
            error={error}
            onSubmitEditing={() => void check(pin)}
            containerStyle={{ marginTop: 22 }}
            leading={<Icon as={MapPin} size={20} color={colors.deep} />}
            style={{ letterSpacing: 3, fontSize: 17 }}
            testID="pin-input"
            trailing={
              checking ? (
                <ActivityIndicator color={colors.deep} />
              ) : (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void check(pin)}
                  disabled={!ready}
                  hitSlop={8}
                >
                  <T size={14} weight="semibold" color={ready ? colors.deep : colors.ink3}>
                    Check
                  </T>
                </Pressable>
              )
            }
          />
          {savedAddress ? (
            <>
              <View style={styles.orRow}>
                <View style={styles.orLine} />
                <T size={13} color={colors.ink2}>
                  or pick a saved address
                </T>
                <View style={styles.orLine} />
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setPin(savedAddress.pinCode);
                  void check(savedAddress.pinCode);
                }}
              >
                <Card style={styles.savedCard}>
                  <IconBox icon={Home} size={40} />
                  <View style={{ flex: 1 }}>
                    <T size={14} weight="semibold" style={{ textTransform: 'capitalize' }}>
                      {savedAddress.label}
                    </T>
                    <T size={12} color={colors.ink2} numberOfLines={1}>
                      {savedAddress.line1} · {savedAddress.pinCode}
                    </T>
                  </View>
                  <Icon as={ChevronRight} size={20} />
                </Card>
              </Pressable>
            </>
          ) : null}
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 12, paddingTop: 8 }}>
        <Button
          label="Continue"
          disabled={!ready}
          loading={checking}
          onPress={() => void check(pin)}
          testID="pin-continue"
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  center: { textAlign: 'center' },
  entry: { paddingHorizontal: 20, marginTop: -40 },
  resultBody: { flex: 1, paddingHorizontal: 20, alignItems: 'center', marginTop: -40 },
  okRing: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.tint2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  okDot: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextCard: {
    alignSelf: 'stretch',
    marginTop: 24,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 26, marginBottom: 14 },
  orLine: { flex: 1, height: 1, backgroundColor: colors.line },
  savedCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
});
