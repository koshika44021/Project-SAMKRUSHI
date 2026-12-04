import { SUPPORT_STATUS_LABELS, SUPPORT_TOPIC_LABELS } from '@samkrushi/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Send, ShieldAlert } from 'lucide-react-native';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StateView } from '@/components/blocks';
import { PhotoStrip } from '@/components/photo-strip';
import { AppBar, Button, Icon, T } from '@/components/ui';
import { addSupportMessage, supportKeys, useSupportTicket } from '@/features/data/support';
import { ApiClientError } from '@/lib/api';
import { dateTimeIst } from '@/lib/format';
import type { PreparedPhoto } from '@/lib/photos';
import { colors, font, radius } from '@/theme/tokens';

/**
 * Support chat (ANDROID §4.20). Shows the customer's messages and our public
 * replies (internal staff notes are never readable by customers, RLS). A
 * reply reopens a resolved chat; a closed chat takes no replies.
 */
export default function TicketScreen() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const thread = useSupportTicket(id ?? null);
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<PreparedPhoto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const data = thread.data;

  if (!data) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.white, paddingTop: insets.top }}>
        <AppBar title="Support chat" onBack={() => router.back()} line />
        {thread.isError ? (
          <StateView
            icon={ShieldAlert}
            title="We couldn't load this chat"
            body="Check your connection and try again."
            action={{ label: 'Try again', onPress: () => void thread.refetch() }}
          />
        ) : (
          <ActivityIndicator color={colors.orange} style={{ marginTop: 40 }} />
        )}
      </View>
    );
  }

  const closed = data.ticket.status === 'closed';
  const send = async () => {
    setSending(true);
    setError(null);
    try {
      await addSupportMessage({ ticketId: data.ticket.id, body: body.trim(), photos });
      setBody('');
      setPhotos([]);
      await Promise.all([
        thread.refetch(),
        queryClient.invalidateQueries({ queryKey: supportKeys.tickets }),
      ]);
    } catch (e) {
      setError(
        e instanceof ApiClientError
          ? (e.fieldErrors[0]?.message ?? e.message)
          : 'Your message could not be sent. Try again.',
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
      <AppBar
        title={SUPPORT_TOPIC_LABELS[data.ticket.topic]}
        subtitle={`${data.ticket.ticketNumber} · ${SUPPORT_STATUS_LABELS[data.ticket.status]}`}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/support'))}
        line
      />
      <ScrollView
        style={{ backgroundColor: colors.surface }}
        contentContainerStyle={{ padding: 12, gap: 10 }}
        refreshControl={
          <RefreshControl
            refreshing={thread.isRefetching}
            onRefresh={() => void thread.refetch()}
          />
        }
        testID="ticket-thread"
      >
        {data.messages.map((message) => {
          const mine = message.authorKind === 'customer';
          return (
            <View
              key={message.id}
              style={[styles.bubble, mine ? styles.mine : styles.theirs]}
              testID={mine ? 'message-mine' : 'message-staff'}
            >
              {!mine ? (
                <T size={12} weight="semibold" color={colors.deep}>
                  SAMKRUSHI support
                </T>
              ) : null}
              <T size={15} style={{ lineHeight: 21 }}>
                {message.body}
              </T>
              {message.photos.length ? (
                <View style={styles.photos}>
                  {message.photos.map((photo) =>
                    photo.url ? (
                      <Image
                        key={photo.id}
                        source={{ uri: photo.url }}
                        style={styles.photo}
                        contentFit="cover"
                        accessibilityLabel="Attached photo"
                      />
                    ) : null,
                  )}
                </View>
              ) : null}
              <T size={11} color={colors.ink2} style={{ alignSelf: 'flex-end' }}>
                {dateTimeIst(message.createdAt)}
              </T>
            </View>
          );
        })}
      </ScrollView>
      {closed ? (
        <View style={[styles.composer, { paddingBottom: insets.bottom + 12, gap: 10 }]}>
          <T size={13} color={colors.ink2}>
            This chat is closed. Start a new one if you still need help.
          </T>
          <Button label="Start a new chat" onPress={() => router.replace('/support/new')} />
        </View>
      ) : (
        <View style={[styles.composer, { paddingBottom: insets.bottom + 12 }]}>
          {error ? (
            <T size={13} color={colors.deep} accessibilityLiveRegion="polite">
              {error}
            </T>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
            <TextInput
              value={body}
              onChangeText={setBody}
              multiline
              maxLength={2000}
              placeholder="Write a message"
              placeholderTextColor={colors.ink3}
              style={styles.input}
              accessibilityLabel="Write a message"
              testID="reply-body"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send"
              accessibilityState={{ disabled: !body.trim() || sending, busy: sending }}
              disabled={!body.trim() || sending}
              onPress={() => void send()}
              style={[styles.send, !body.trim() || sending ? { opacity: 0.5 } : null]}
              testID="reply-send"
            >
              {sending ? (
                <ActivityIndicator color={colors.pure} />
              ) : (
                <Icon as={Send} size={20} color={colors.pure} />
              )}
            </Pressable>
          </View>
          <PhotoStrip photos={photos} onChange={setPhotos} disabled={sending} />
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  bubble: { maxWidth: '86%', borderRadius: radius.xl, padding: 12, gap: 4 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.tint2 },
  theirs: {
    alignSelf: 'flex-start',
    backgroundColor: colors.pure,
    borderWidth: 1,
    borderColor: colors.line,
  },
  photos: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 4 },
  photo: { width: 96, height: 96, borderRadius: radius.lg, backgroundColor: colors.surface },
  composer: {
    paddingHorizontal: 12,
    paddingTop: 10,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.white,
  },
  input: {
    flex: 1,
    minHeight: 46,
    maxHeight: 120,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    backgroundColor: colors.pure,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: font.regular,
    fontSize: 15,
    color: colors.ink,
  },
  send: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
