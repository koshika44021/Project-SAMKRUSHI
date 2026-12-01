import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Clock, MessageCircle } from 'lucide-react-native';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Icon, RoundButton, T } from '@/components/ui';
import { OTP_RESEND_SECONDS, requestOtp, verifyOtp } from '@/features/data/auth';
import { displayPhone } from '@/lib/format';
import { colors, font, radius } from '@/theme/tokens';
import { authMessage, verifyMessage } from '@/features/data/auth-messages';

/** Verification code (ANDROID §4.8, design 06). OTPs are never logged. */
export default function Otp() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { phone = '', returnTo } = useLocalSearchParams<{ phone: string; returnTo?: string }>();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [left, setLeft] = useState(OTP_RESEND_SECONDS);

  useEffect(() => {
    if (left <= 0) return undefined;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const verify = async (value: string) => {
    if (value.length !== 6) return;
    setVerifying(true);
    setError(null);
    try {
      await verifyOtp({ phone, code: value });
      await queryClient.invalidateQueries();
      // Back to where sign-in started (e.g. the cart, which is kept).
      if (router.canDismiss()) router.dismiss(2);
      else router.replace((returnTo ?? '/(tabs)') as never);
    } catch (e) {
      setError(verifyMessage(e));
      setCode('');
    } finally {
      setVerifying(false);
    }
  };

  const resend = async () => {
    setError(null);
    try {
      await requestOtp({ phone });
      setLeft(OTP_RESEND_SECONDS);
    } catch (e) {
      setError(authMessage(e));
    }
  };

  return (
    <KeyboardAvoidingView style={[styles.screen, { paddingTop: insets.top }]} behavior="height">
      <View style={{ padding: 10 }}>
        <RoundButton
          icon={ArrowLeft}
          label="Back"
          onPress={() => router.back()}
          background="transparent"
        />
      </View>
      <View style={{ flex: 1, paddingHorizontal: 20 }}>
        <T size={26} weight="bold" accessibilityRole="header">
          Verify your number
        </T>
        <T size={14} color={colors.ink2} style={{ marginTop: 6 }}>
          Enter the 6-digit code sent to{' '}
          <T size={14} weight="bold">
            {displayPhone(phone)}
          </T>
        </T>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          hitSlop={8}
          style={{ alignSelf: 'flex-start' }}
        >
          <T size={14} weight="semibold" color={colors.deep}>
            Edit
          </T>
        </Pressable>

        <Pressable
          onPress={() => input.current?.focus()}
          style={styles.boxes}
          accessibilityLabel="Verification code"
        >
          {Array.from({ length: 6 }, (_, i) => {
            const active = i === code.length && !verifying;
            return (
              <View
                key={i}
                style={[
                  styles.box,
                  active ? styles.boxOn : null,
                  error ? { borderColor: colors.deep } : null,
                ]}
              >
                <T size={22} weight="semibold">
                  {code[i] ?? (active ? '|' : '')}
                </T>
              </View>
            );
          })}
        </Pressable>
        <TextInput
          ref={input}
          value={code}
          onChangeText={(v) => {
            const next = v.replace(/\D/g, '').slice(0, 6);
            setCode(next);
            setError(null);
            if (next.length === 6) void verify(next);
          }}
          keyboardType="number-pad"
          autoComplete="sms-otp"
          textContentType="oneTimeCode"
          autoFocus
          maxLength={6}
          style={styles.hidden}
          accessibilityLabel="Verification code"
          testID="otp-input"
        />
        {error ? (
          <T
            size={13}
            color={colors.deep}
            style={{ marginTop: 10 }}
            accessibilityLiveRegion="polite"
          >
            {error}
          </T>
        ) : null}

        <View style={styles.resend}>
          <Icon as={Clock} size={18} color={colors.ink2} />
          {left > 0 ? (
            <T size={14} color={colors.ink2}>
              Resend code in{' '}
              <T size={14} weight="bold">
                00:{String(left).padStart(2, '0')}
              </T>
            </T>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => void resend()} hitSlop={8}>
              <T size={14} weight="semibold" color={colors.deep}>
                Resend code
              </T>
            </Pressable>
          )}
        </View>

        <View style={styles.hint}>
          <Icon as={MessageCircle} size={20} color={colors.deep} />
          <T size={14} style={{ flex: 1, lineHeight: 20 }}>
            Your phone may offer to fill in the code when the SMS arrives.
          </T>
        </View>
      </View>
      <View style={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 12 }}>
        <Button
          label="Verify & continue"
          disabled={code.length !== 6}
          loading={verifying}
          onPress={() => void verify(code)}
          testID="otp-verify"
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  boxes: { flexDirection: 'row', gap: 10, marginTop: 24 },
  box: {
    flex: 1,
    height: 56,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.pure,
  },
  boxOn: { borderColor: colors.orange, borderWidth: 2 },
  hidden: { position: 'absolute', opacity: 0, height: 1, width: 1, fontFamily: font.regular },
  resend: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 18 },
  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.tint,
    borderRadius: radius.xl,
    padding: 16,
    marginTop: 24,
  },
});
