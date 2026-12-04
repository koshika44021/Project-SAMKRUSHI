import { SUPPORT_TOPIC_LABELS, SUPPORT_TOPICS, type SupportTopic } from '@samkrushi/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { ReceiptIndianRupee, X } from 'lucide-react-native';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PhotoStrip } from '@/components/photo-strip';
import { AppBar, Button, Icon, T } from '@/components/ui';
import { createSupportTicket, supportKeys } from '@/features/data/support';
import { ApiClientError } from '@/lib/api';
import type { PreparedPhoto } from '@/lib/photos';
import { colors, font, radius } from '@/theme/tokens';

const isTopic = (value: string | undefined): value is SupportTopic =>
  (SUPPORT_TOPICS as readonly string[]).includes(value ?? '');

/** New support ticket (ANDROID §4.20): topic, optional own order, message, photos. */
export default function NewTicketScreen() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ topic?: string; orderId?: string; orderNumber?: string }>();
  const [topic, setTopic] = useState<SupportTopic | null>(
    isTopic(params.topic) ? params.topic : null,
  );
  const [order, setOrder] = useState(
    params.orderId ? { id: params.orderId, number: params.orderNumber ?? '' } : null,
  );
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<PreparedPhoto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const ready = topic !== null && body.trim().length > 0;

  const send = async () => {
    if (!topic) return;
    setSending(true);
    setError(null);
    try {
      const created = await createSupportTicket({
        topic,
        orderId: order?.id ?? null,
        body: body.trim(),
        photos,
      });
      await queryClient.invalidateQueries({ queryKey: supportKeys.tickets });
      router.replace({ pathname: '/support/[id]', params: { id: created.ticketId } });
    } catch (e) {
      setError(
        e instanceof ApiClientError
          ? (e.fieldErrors[0]?.message ?? e.message)
          : 'Your message could not be sent. Check your connection and try again.',
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.white, paddingTop: insets.top }}
      behavior="height"
    >
      <AppBar title="Report an issue" onBack={() => router.back()} line />
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 18 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ gap: 10 }}>
          <T size={15} weight="semibold">
            What do you need help with?
          </T>
          <View style={styles.chips}>
            {SUPPORT_TOPICS.map((t) => {
              const on = t === topic;
              return (
                <Pressable
                  key={t}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => setTopic(t)}
                  style={[styles.chip, on ? styles.chipOn : null]}
                  testID={`ticket-topic-${t}`}
                >
                  <T size={14} weight="medium" color={on ? colors.pure : colors.ink}>
                    {SUPPORT_TOPIC_LABELS[t]}
                  </T>
                </Pressable>
              );
            })}
          </View>
        </View>

        {order ? (
          <View style={styles.order}>
            <Icon as={ReceiptIndianRupee} size={20} color={colors.deep} />
            <T size={14} weight="medium" style={{ flex: 1 }}>
              About order #{order.number}
            </T>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Not about this order"
              onPress={() => setOrder(null)}
              hitSlop={10}
            >
              <Icon as={X} size={18} color={colors.ink2} />
            </Pressable>
          </View>
        ) : null}

        <View style={{ gap: 8 }}>
          <T size={15} weight="semibold">
            Tell us what happened
          </T>
          <TextInput
            value={body}
            onChangeText={setBody}
            multiline
            maxLength={2000}
            placeholder="For example: one bunch of coriander was missing"
            placeholderTextColor={colors.ink3}
            style={styles.textarea}
            accessibilityLabel="Tell us what happened"
            testID="ticket-body"
          />
        </View>

        <PhotoStrip photos={photos} onChange={setPhotos} disabled={sending} />

        {error ? (
          <T size={13} color={colors.deep} accessibilityLiveRegion="polite">
            {error}
          </T>
        ) : null}
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 12 }}>
        <Button
          label="Send"
          disabled={!ready}
          loading={sending}
          onPress={() => void send()}
          testID="ticket-send"
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: colors.pure,
  },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  order: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.tint,
    borderRadius: radius.lg,
    padding: 12,
  },
  textarea: {
    minHeight: 120,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    backgroundColor: colors.pure,
    padding: 14,
    textAlignVertical: 'top',
    fontFamily: font.regular,
    fontSize: 15,
    color: colors.ink,
  },
});
