import { normalizeIndianMobile } from '@samkrushi/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Check, X } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Field, Logo } from '@/components/blocks';
import { Button, Icon, RoundButton, T } from '@/components/ui';
import { requestOtp } from '@/features/data/auth';
import { authMessage } from '@/features/data/auth-messages';
import { colors } from '@/theme/tokens';

/** Phone sign-in (ANDROID §4.8, design 05). Founder decision 22: phone OTP. */
export default function Login() {
  const insets = useSafeAreaInsets();
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const [digits, setDigits] = useState('');
  const [accepted, setAccepted] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const phone = normalizeIndianMobile(digits);
  const pretty = digits.length > 5 ? `${digits.slice(0, 5)} ${digits.slice(5)}` : digits;

  const send = async () => {
    if (!phone) {
      setError('Enter a valid 10-digit mobile number');
      return;
    }
    setSending(true);
    setError(null);
    try {
      await requestOtp({ phone });
      router.push({ pathname: '/otp', params: { phone, ...(returnTo ? { returnTo } : {}) } });
    } catch (e) {
      setError(authMessage(e));
    } finally {
      setSending(false);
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
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <Logo width={190} />
        <T
          size={24}
          weight="bold"
          style={{ marginTop: 40, textAlign: 'center' }}
          accessibilityRole="header"
        >
          Welcome to SAMKRUSHI
        </T>
        <T size={16} style={{ textAlign: 'center' }}>
          Log in or sign up
        </T>
        <T
          size={14}
          color={colors.ink2}
          style={{ textAlign: 'center', marginTop: 22, marginBottom: 14 }}
        >
          Enter your mobile number to continue
        </T>
        <Field
          value={pretty}
          onChangeText={(v) => {
            setDigits(v.replace(/\D/g, '').slice(0, 10));
            setError(null);
          }}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          placeholder="98765 43210"
          accessibilityLabel="Mobile number"
          error={error}
          containerStyle={{ alignSelf: 'stretch' }}
          style={{ fontSize: 17, letterSpacing: 0.5 }}
          testID="login-phone"
          leading={
            <View style={styles.cc}>
              <T size={16} weight="semibold">
                +91
              </T>
            </View>
          }
          trailing={
            digits ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear number"
                onPress={() => setDigits('')}
                hitSlop={10}
              >
                <Icon as={X} size={20} color={colors.ink2} />
              </Pressable>
            ) : null
          }
        />
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: accepted }}
          onPress={() => setAccepted((v) => !v)}
          style={styles.consent}
        >
          <View style={[styles.box, accepted ? styles.boxOn : null]}>
            {accepted ? <Icon as={Check} size={14} color={colors.pure} strokeWidth={3} /> : null}
          </View>
          <T size={14} style={{ flex: 1, lineHeight: 21 }}>
            I accept the{' '}
            <T
              size={14}
              color={colors.deep}
              style={styles.link}
              onPress={() => router.push({ pathname: '/policy/[type]', params: { type: 'terms' } })}
            >
              Terms & Conditions
            </T>{' '}
            and{' '}
            <T
              size={14}
              color={colors.deep}
              style={styles.link}
              onPress={() =>
                router.push({ pathname: '/policy/[type]', params: { type: 'privacy' } })
              }
            >
              Privacy Policy
            </T>
          </T>
        </Pressable>
        <T size={14} style={{ textAlign: 'center', marginTop: 28 }}>
          Having trouble logging in?{' '}
          <T
            size={14}
            weight="semibold"
            color={colors.deep}
            style={styles.link}
            onPress={() => router.push('/help')}
          >
            Get help
          </T>
        </T>
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 12 }}>
        <Button
          label="Get OTP"
          disabled={!phone || !accepted}
          loading={sending}
          onPress={() => void send()}
          testID="login-get-otp"
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  body: { alignItems: 'center', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 20 },
  cc: { paddingRight: 12, borderRightWidth: 1, borderRightColor: colors.line, marginRight: 2 },
  consent: {
    flexDirection: 'row',
    gap: 12,
    alignSelf: 'stretch',
    marginTop: 18,
    alignItems: 'flex-start',
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  boxOn: { backgroundColor: colors.orange, borderColor: colors.orange },
  link: { textDecorationLine: 'underline' },
});
