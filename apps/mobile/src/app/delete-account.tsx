import {
  ACCOUNT_DELETION_EXPLANATION,
  ACCOUNT_DELETION_STATUS_LABELS,
  DELETION_BLOCKER_MESSAGES,
} from '@samkrushi/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { CircleAlert, ShieldCheck, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Field } from '@/components/blocks';
import { AppBar, Button, Card, Icon, T } from '@/components/ui';
import { useSession } from '@/features/data/auth';
import { authMessage, verifyMessage } from '@/features/data/auth-messages';
import { useProfile } from '@/features/data/queries';
import {
  requestAccountDeletion,
  sendStepUpCode,
  supportKeys,
  useAccountDeletion,
  verifyStepUpCode,
  withdrawAccountDeletion,
} from '@/features/data/support';
import { ApiClientError } from '@/lib/api';
import { dateTimeIst, displayPhone } from '@/lib/format';
import { colors } from '@/theme/tokens';

type Step = 'intro' | 'code' | 'confirm';

/**
 * Delete account (ANDROID §4.21, decision 46). The customer re-verifies the
 * phone with a fresh OTP, then asks; our team reviews the request. Nothing
 * here says the account is deleted until the server reports it.
 */
export default function DeleteAccountScreen() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { session } = useSession();
  const profile = useProfile(Boolean(session));
  const status = useAccountDeletion(Boolean(session));
  const phone =
    profile.data?.phone ??
    (session?.user.phone ? `+${session.user.phone.replace(/^\+/, '')}` : null);
  const [step, setStep] = useState<Step>('intro');
  const [code, setCode] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => queryClient.invalidateQueries({ queryKey: supportKeys.deletion });
  const run = async (fn: () => Promise<void>, message: (e: unknown) => string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () =>
    run(async () => {
      if (!phone) throw new Error('no phone');
      await sendStepUpCode(phone);
      setCode('');
      setStep('code');
    }, authMessage);

  const verify = () =>
    run(async () => {
      await verifyStepUpCode(phone ?? '', code);
      setStep('confirm');
    }, verifyMessage);

  const submit = () =>
    run(
      async () => {
        const result = await requestAccountDeletion(reason);
        if (result.outcome === 'blocked') {
          setError(result.blockers.map((b) => DELETION_BLOCKER_MESSAGES[b]).join(' '));
          return;
        }
        setStep('intro');
        await refresh();
      },
      (e) => {
        if (e instanceof ApiClientError && e.code === 'UNAUTHENTICATED') setStep('intro');
        return e instanceof ApiClientError ? e.message : 'Something went wrong. Please try again.';
      },
    );

  const withdraw = () =>
    Alert.alert('Keep your account?', 'Your deletion request will be withdrawn.', [
      { text: 'Back', style: 'cancel' },
      {
        text: 'Withdraw request',
        onPress: () =>
          void run(
            async () => {
              await withdrawAccountDeletion();
              await refresh();
            },
            () => 'The request could not be withdrawn. It may already be in review.',
          ),
      },
    ]);

  const request = status.data?.request ?? null;
  const open = request && (request.status === 'requested' || request.status === 'processing');
  const blockers = status.data?.blockers ?? [];

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.surface, paddingTop: insets.top }}
      behavior="height"
    >
      <AppBar title="Delete account" onBack={() => router.back()} line />
      <ScrollView
        contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: insets.bottom + 24 }}
        keyboardShouldPersistTaps="handled"
      >
        <Card style={{ padding: 16, gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Icon as={Trash2} size={22} color={colors.deep} />
            <T size={17} weight="bold">
              What happens
            </T>
          </View>
          {ACCOUNT_DELETION_EXPLANATION.map((line) => (
            <T key={line} size={14} color={colors.ink2} style={{ lineHeight: 20 }}>
              • {line}
            </T>
          ))}
        </Card>

        {status.isLoading ? <ActivityIndicator color={colors.orange} /> : null}

        {request ? (
          <Card style={{ padding: 16, gap: 6 }} testID="deletion-status">
            <T size={13} color={colors.ink2}>
              Your request · {dateTimeIst(request.createdAt)}
            </T>
            <T size={16} weight="semibold">
              {ACCOUNT_DELETION_STATUS_LABELS[request.status]}
            </T>
            {request.decisionNote ? (
              <T size={13} color={colors.ink2}>
                {request.decisionNote}
              </T>
            ) : null}
            {request.status === 'requested' ? (
              <Button
                label="Withdraw request"
                variant="outline"
                onPress={withdraw}
                disabled={busy}
                style={{ marginTop: 8 }}
                testID="deletion-withdraw"
              />
            ) : null}
          </Card>
        ) : null}

        {!open && blockers.length ? (
          <Card style={{ padding: 16, flexDirection: 'row', gap: 10 }} testID="deletion-blockers">
            <Icon as={CircleAlert} size={20} color={colors.deep} />
            <T size={14} style={{ flex: 1, lineHeight: 20 }}>
              {blockers.map((b) => DELETION_BLOCKER_MESSAGES[b]).join(' ')}
            </T>
          </Card>
        ) : null}

        {error ? (
          <T size={13} color={colors.deep} accessibilityLiveRegion="polite" testID="deletion-error">
            {error}
          </T>
        ) : null}

        {!open && !blockers.length && status.data ? (
          step === 'intro' ? (
            <Card style={{ padding: 16, gap: 12 }}>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                <Icon as={ShieldCheck} size={22} color={colors.deep} />
                <T size={14} style={{ flex: 1, lineHeight: 20 }}>
                  To keep your account safe, we&apos;ll send a code to {displayPhone(phone)}.
                </T>
              </View>
              <Button
                label="Send code"
                loading={busy}
                disabled={!phone}
                onPress={() => void sendCode()}
                testID="deletion-send-code"
              />
            </Card>
          ) : step === 'code' ? (
            <Card style={{ padding: 16, gap: 12 }}>
              <Field
                label="6-digit code"
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad"
                autoComplete="sms-otp"
                textContentType="oneTimeCode"
                maxLength={6}
                testID="deletion-code"
              />
              <Button
                label="Verify"
                loading={busy}
                disabled={code.length !== 6}
                onPress={() => void verify()}
                testID="deletion-verify"
              />
            </Card>
          ) : (
            <Card style={{ padding: 16, gap: 12 }}>
              <Field
                label="Why are you leaving? (optional)"
                value={reason}
                onChangeText={setReason}
                maxLength={300}
                testID="deletion-reason"
              />
              <Button
                label="Request account deletion"
                variant="dark"
                loading={busy}
                onPress={() => void submit()}
                testID="deletion-request"
              />
            </Card>
          )
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
