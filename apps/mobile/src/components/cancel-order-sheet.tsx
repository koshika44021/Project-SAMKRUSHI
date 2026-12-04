import {
  CANCELLATION_REASON_CODES,
  CANCELLATION_REASON_LABELS,
  type CancellationReasonCode,
  type CustomerCancelOrderData,
} from '@samkrushi/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { cancelOrder } from '@/features/data/support';
import { ApiClientError } from '@/lib/api';
import { colors } from '@/theme/tokens';
import { Field, Sheet } from './blocks';
import { Button, T } from './ui';

/**
 * Cancel this order? (design 29, decision 42). The server decides whether
 * the order is cancelled at once or a request goes to our team; the sheet
 * only says which to expect (`requiresApproval` from get-order-status).
 */
export function CancelOrderSheet({
  visible,
  onClose,
  orderId,
  requiresApproval,
  onDone,
}: {
  visible: boolean;
  onClose: () => void;
  orderId: string;
  requiresApproval: boolean;
  onDone: (result: CustomerCancelOrderData) => void;
}) {
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Cancel this order?"
      subtitle={
        requiresApproval
          ? "We've started preparing it, so our team will confirm. Refund status will show on your order."
          : 'Tell us why. Refund status will show on your order.'
      }
    >
      {/* Mounted per opening, so every opening starts fresh. */}
      {visible ? (
        <ReasonForm
          orderId={orderId}
          requiresApproval={requiresApproval}
          onClose={onClose}
          onDone={onDone}
        />
      ) : null}
    </Sheet>
  );
}

function ReasonForm({
  orderId,
  requiresApproval,
  onClose,
  onDone,
}: {
  orderId: string;
  requiresApproval: boolean;
  onClose: () => void;
  onDone: (result: CustomerCancelOrderData) => void;
}) {
  const [reason, setReason] = useState<CancellationReasonCode>('ordered_by_mistake');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const needsText = reason === 'other';
  const ready = !needsText || text.trim().length >= 3;

  const submit = async () => {
    setSending(true);
    setError(null);
    try {
      const result = await cancelOrder({
        orderId,
        reasonCode: reason,
        reasonText: needsText ? text.trim() : null,
      });
      onDone(result);
      onClose();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <View>
      <View accessibilityRole="radiogroup">
        {CANCELLATION_REASON_CODES.map((code, index) => {
          const on = code === reason;
          return (
            <Pressable
              key={code}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => setReason(code)}
              style={[styles.option, index ? styles.optionLine : null]}
              testID={`cancel-reason-${code}`}
            >
              <View style={[styles.radio, on ? styles.radioOn : null]}>
                {on ? <View style={styles.radioDot} /> : null}
              </View>
              <T size={16} weight="medium" style={{ flex: 1 }}>
                {CANCELLATION_REASON_LABELS[code]}
              </T>
            </Pressable>
          );
        })}
      </View>
      {needsText ? (
        <Field
          label="Tell us more"
          value={text}
          onChangeText={setText}
          maxLength={300}
          placeholder="At least 3 characters"
          containerStyle={{ marginTop: 8 }}
          testID="cancel-reason-text"
        />
      ) : null}
      {error ? (
        <T size={13} color={colors.deep} style={{ marginTop: 10 }} accessibilityLiveRegion="polite">
          {error}
        </T>
      ) : null}
      <View style={styles.actions}>
        <Button
          label="Keep order"
          variant="outline"
          onPress={onClose}
          style={{ flex: 1 }}
          testID="cancel-keep"
        />
        <Button
          label={requiresApproval ? 'Request cancellation' : 'Cancel order'}
          variant="dark"
          disabled={!ready}
          loading={sending}
          onPress={() => void submit()}
          style={{ flex: 1 }}
          testID="cancel-confirm"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  option: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 16 },
  optionLine: { borderTopWidth: 1, borderTopColor: colors.line },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.orange, backgroundColor: colors.orange },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.pure },
  actions: { flexDirection: 'row', gap: 12, marginTop: 16 },
});
