import {
  type AccountDeletionData,
  accountDeletionDataSchema,
  addSupportMessageDataSchema,
  createSupportTicketDataSchema,
  createUploadUrlDataSchema,
  type CustomerCancelOrderInput,
  customerCancelOrderDataSchema,
  requestAccountDeletionDataSchema,
  SUPPORT_ATTACHMENT_COLUMNS,
  SUPPORT_MESSAGE_COLUMNS,
  SUPPORT_TICKET_COLUMNS,
  type SupportMessageRow,
  supportMessageFromRow,
  type SupportTicketRow,
  supportTicketFromRow,
  type SupportTopic,
} from '@samkrushi/shared';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { apiPost } from '@/lib/api';
import type { PreparedPhoto } from '@/lib/photos';
import { accessToken, supabase } from '@/lib/supabase';

/**
 * Phase 8 customer data (ANDROID §4.18, §4.20, §4.21; ADR-0016). Reads are
 * RLS-direct (own tickets, public replies, own photos); every write goes
 * through an Edge Function that checks ownership and rate limits.
 */
export const supportKeys = {
  tickets: ['support-tickets'] as const,
  ticket: (id: string) => ['support-ticket', id] as const,
  deletion: ['account-deletion'] as const,
};

// ------------------------------------------------------------ cancellation
export async function cancelOrder(input: CustomerCancelOrderInput) {
  return apiPost('cancel-order', customerCancelOrderDataSchema, input, {
    token: await accessToken(),
  });
}

// ----------------------------------------------------------------- tickets
export function useSupportTickets(enabled: boolean) {
  return useQuery({
    queryKey: supportKeys.tickets,
    queryFn: async (): Promise<SupportTicketRow[]> => {
      const { data, error } = await supabase()
        .from('support_tickets')
        .select(SUPPORT_TICKET_COLUMNS)
        .order('last_message_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []).map((row) => supportTicketFromRow(row as Record<string, unknown>));
    },
    enabled,
  });
}

export interface TicketPhoto {
  id: string;
  url: string | null;
}
export interface TicketThread {
  ticket: SupportTicketRow;
  messages: (SupportMessageRow & { photos: TicketPhoto[] })[];
}

const attachmentRowSchema = z.object({
  id: z.uuid(),
  message_id: z.uuid().nullable(),
  storage_path: z.string(),
});
const PHOTO_URL_SECONDS = 300;

export function useSupportTicket(ticketId: string | null) {
  return useQuery({
    queryKey: supportKeys.ticket(ticketId ?? ''),
    queryFn: async (): Promise<TicketThread> => {
      const db = supabase();
      const [ticket, messages, attachments] = await Promise.all([
        db.from('support_tickets').select(SUPPORT_TICKET_COLUMNS).eq('id', ticketId).single(),
        db
          .from('support_messages')
          .select(SUPPORT_MESSAGE_COLUMNS)
          .eq('ticket_id', ticketId)
          .order('created_at', { ascending: true }),
        db
          .from('support_attachments')
          .select(SUPPORT_ATTACHMENT_COLUMNS)
          .eq('ticket_id', ticketId)
          .order('created_at', { ascending: true }),
      ]);
      if (ticket.error) throw ticket.error;
      if (messages.error) throw messages.error;
      if (attachments.error) throw attachments.error;
      const rows = z.array(attachmentRowSchema).parse(attachments.data ?? []);
      const urls = new Map<string, string>();
      if (rows.length) {
        // Owners may read their own folder; short-lived URLs, never stored.
        const { data } = await db.storage.from('support-attachments').createSignedUrls(
          rows.map((r) => r.storage_path),
          PHOTO_URL_SECONDS,
        );
        for (const item of data ?? [])
          if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
      }
      return {
        ticket: supportTicketFromRow(ticket.data as Record<string, unknown>),
        messages: (messages.data ?? []).map((row) => {
          const message = supportMessageFromRow(row as Record<string, unknown>);
          return {
            ...message,
            photos: rows
              .filter((r) => r.message_id === message.id)
              .map((r) => ({ id: r.id, url: urls.get(r.storage_path) ?? null })),
          };
        }),
      };
    },
    enabled: Boolean(ticketId),
  });
}

/** Uploads prepared photos to single-use signed URLs; returns their attachment ids. */
export async function uploadSupportPhotos(photos: PreparedPhoto[]): Promise<string[]> {
  const token = await accessToken();
  const ids: string[] = [];
  for (const photo of photos) {
    const bytes = await (await fetch(photo.uri)).arrayBuffer();
    const slot = await apiPost(
      'create-upload-url',
      createUploadUrlDataSchema,
      { contentType: 'image/jpeg', sizeBytes: bytes.byteLength },
      { token },
    );
    const { error } = await supabase()
      .storage.from(slot.bucket)
      .uploadToSignedUrl(slot.path, slot.token, bytes, { contentType: 'image/jpeg' });
    if (error) throw error;
    ids.push(slot.attachmentId);
  }
  return ids;
}

export async function createSupportTicket(input: {
  topic: SupportTopic;
  orderId: string | null;
  body: string;
  photos: PreparedPhoto[];
}) {
  const attachmentIds = await uploadSupportPhotos(input.photos);
  return apiPost(
    'create-support-ticket',
    createSupportTicketDataSchema,
    { topic: input.topic, orderId: input.orderId, body: input.body, attachmentIds },
    { token: await accessToken() },
  );
}

export async function addSupportMessage(input: {
  ticketId: string;
  body: string;
  photos: PreparedPhoto[];
}) {
  const attachmentIds = await uploadSupportPhotos(input.photos);
  return apiPost(
    'add-support-message',
    addSupportMessageDataSchema,
    { ticketId: input.ticketId, body: input.body, attachmentIds },
    { token: await accessToken() },
  );
}

// -------------------------------------------------------- account deletion
export function useAccountDeletion(enabled: boolean) {
  return useQuery({
    queryKey: supportKeys.deletion,
    queryFn: async (): Promise<AccountDeletionData> => {
      const { data, error } = await supabase().rpc('customer_account_deletion_status');
      if (error) throw error;
      return accountDeletionDataSchema.parse(data);
    },
    enabled,
  });
}

/** Step-up (decision 46): a fresh phone OTP for the signed-in number. */
export async function sendStepUpCode(phone: string): Promise<void> {
  const { error } = await supabase().auth.signInWithOtp({
    phone,
    options: { shouldCreateUser: false },
  });
  if (error) throw error;
}

export async function verifyStepUpCode(phone: string, code: string): Promise<void> {
  const { data, error } = await supabase().auth.verifyOtp({ phone, token: code, type: 'sms' });
  if (error || !data.session) throw error ?? new Error('Verification failed');
}

export async function requestAccountDeletion(reason: string) {
  return apiPost(
    'request-account-deletion',
    requestAccountDeletionDataSchema,
    reason.trim() ? { reason: reason.trim() } : {},
    { token: await accessToken() },
  );
}

export async function withdrawAccountDeletion(): Promise<void> {
  const { error } = await supabase().rpc('customer_withdraw_account_deletion');
  if (error) throw error;
}
