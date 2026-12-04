import { SUPPORT_STATUS_LABELS, SUPPORT_TOPIC_LABELS } from '@samkrushi/shared';
import { router } from 'expo-router';
import { ChevronRight, MessageCircle } from 'lucide-react-native';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StateView } from '@/components/blocks';
import { AppBar, Button, Icon, T } from '@/components/ui';
import { useSession } from '@/features/data/auth';
import { useSupportTickets } from '@/features/data/support';
import { dateTimeIst } from '@/lib/format';
import { colors, radius } from '@/theme/tokens';

/** "Chat with us" (decision 45): the customer's support tickets, newest activity first. */
export default function TicketsScreen() {
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const tickets = useSupportTickets(Boolean(session));

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface, paddingTop: insets.top }}>
      <AppBar title="Your support chats" onBack={() => router.back()} line />
      {tickets.isLoading ? (
        <ActivityIndicator color={colors.orange} style={{ marginTop: 40 }} />
      ) : tickets.isError ? (
        <StateView
          icon={MessageCircle}
          title="We couldn't load your chats"
          body="Check your connection and try again."
          action={{ label: 'Try again', onPress: () => void tickets.refetch() }}
        />
      ) : !tickets.data?.length ? (
        <StateView
          icon={MessageCircle}
          title="No chats yet"
          body="Ask us anything about your orders, payments or account."
          action={{ label: 'Start a chat', onPress: () => router.push('/support/new') }}
        />
      ) : (
        <FlatList
          data={tickets.data}
          keyExtractor={(t) => t.id}
          contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: 100 }}
          refreshControl={
            <RefreshControl
              refreshing={tickets.isRefetching}
              onRefresh={() => void tickets.refetch()}
            />
          }
          renderItem={({ item }) => {
            const replied = item.status === 'waiting_on_customer';
            return (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/support/[id]', params: { id: item.id } })}
                style={styles.card}
                testID={`ticket-${item.ticketNumber}`}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <T size={16} weight="semibold" numberOfLines={1}>
                    {SUPPORT_TOPIC_LABELS[item.topic]}
                  </T>
                  <T size={13} color={colors.ink2}>
                    {item.ticketNumber} · {dateTimeIst(item.lastMessageAt)}
                  </T>
                  <T size={13} weight="semibold" color={replied ? colors.deep : colors.ink2}>
                    {SUPPORT_STATUS_LABELS[item.status]}
                  </T>
                </View>
                <Icon as={ChevronRight} size={20} color={colors.ink2} />
              </Pressable>
            );
          }}
        />
      )}
      {tickets.data?.length ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
          <Button label="Start a new chat" onPress={() => router.push('/support/new')} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.pure,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 8,
    backgroundColor: colors.surface,
  },
});
