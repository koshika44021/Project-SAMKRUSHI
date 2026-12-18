import { z } from 'zod';
import { nonNegativePaiseSchema } from './money.ts';
import { businessDateSchema } from './time.ts';

/**
 * Support tickets, account deletion and COD reconciliation (ADR-0016,
 * decisions 43–47). The database checks ownership, roles and every
 * transition; these schemas describe inputs and the customer-facing rows.
 */

// ---------------------------------------------------------------- tickets
export const SUPPORT_TOPICS = [
  'missing_damaged',
  'delivery_slots',
  'payments_refunds',
  'account_addresses',
  'other',
] as const;
export const supportTopicSchema = z.enum(SUPPORT_TOPICS);
export type SupportTopic = z.infer<typeof supportTopicSchema>;
/** Help topics on design 23 (decision 43). */
export const SUPPORT_TOPIC_LABELS: Record<SupportTopic, string> = {
  missing_damaged: 'Missing or damaged items',
  delivery_slots: 'Delivery & slots',
  payments_refunds: 'Payments & refunds',
  account_addresses: 'Account & addresses',
  other: 'Something else',
};

export const SUPPORT_TICKET_STATUSES = [
  'open',
  'waiting_on_customer',
  'resolved',
  'closed',
] as const;
export const supportTicketStatusSchema = z.enum(SUPPORT_TICKET_STATUSES);
export type SupportTicketStatus = z.infer<typeof supportTicketStatusSchema>;
export const SUPPORT_STATUS_LABELS: Record<SupportTicketStatus, string> = {
  open: 'Open',
  waiting_on_customer: 'Waiting for your reply',
  resolved: 'Resolved',
  closed: 'Closed',
};
/** Staff wording for the same states (inbox, design 17). */
export const SUPPORT_STAFF_STATUS_LABELS: Record<SupportTicketStatus, string> = {
  open: 'Open',
  waiting_on_customer: 'Waiting on customer',
  resolved: 'Resolved',
  closed: 'Closed',
};

/** Prototype attachment policy (decision 44); the server setting is authoritative. */
export const SUPPORT_ATTACHMENT_POLICY = {
  maxPerMessage: 3,
  maxBytes: 5 * 1024 * 1024,
  contentTypes: ['image/jpeg', 'image/png', 'image/webp'],
} as const;
export const supportContentTypeSchema = z.enum(SUPPORT_ATTACHMENT_POLICY.contentTypes);

const messageBody = z
  .string()
  .trim()
  .min(1, 'Write a message')
  .max(2000, 'Keep the message under 2000 characters');
const attachmentIds = z
  .array(z.uuid())
  .max(SUPPORT_ATTACHMENT_POLICY.maxPerMessage, 'Attach at most 3 photos')
  .default([]);

export const createSupportTicketSchema = z.object({
  topic: supportTopicSchema,
  orderId: z.uuid().nullable().optional(),
  body: messageBody,
  attachmentIds,
});
export type CreateSupportTicketInput = z.output<typeof createSupportTicketSchema>;
export const createSupportTicketDataSchema = z.object({
  ticketId: z.uuid(),
  ticketNumber: z.string().regex(/^SAM-TKT-\d{6,}$/),
  messageId: z.uuid(),
  status: supportTicketStatusSchema,
});

export const addSupportMessageSchema = z.object({
  ticketId: z.uuid(),
  body: messageBody,
  attachmentIds,
});
export const addSupportMessageDataSchema = z.object({
  ticketId: z.uuid(),
  messageId: z.uuid(),
  status: supportTicketStatusSchema,
});

/** `create-upload-url`: a single-use signed upload URL for one photo. */
export const createUploadUrlSchema = z.object({
  contentType: supportContentTypeSchema,
  sizeBytes: z.int().min(1).max(SUPPORT_ATTACHMENT_POLICY.maxBytes, 'Photos can be up to 5 MB'),
});
export const createUploadUrlDataSchema = z.object({
  attachmentId: z.uuid(),
  uploadUrl: z.url(),
  token: z.string(),
  path: z.string(),
  bucket: z.literal('support-attachments'),
});
export type CreateUploadUrlData = z.infer<typeof createUploadUrlDataSchema>;

/** Rows the customer reads RLS-direct (snake_case columns mapped). */
export const SUPPORT_TICKET_COLUMNS =
  'id, ticket_number, order_id, topic, status, last_message_at, last_staff_message_at, created_at, resolved_at';
export const supportTicketRowSchema = z.object({
  id: z.uuid(),
  ticketNumber: z.string(),
  orderId: z.uuid().nullable(),
  topic: supportTopicSchema,
  status: supportTicketStatusSchema,
  lastMessageAt: z.string(),
  lastStaffMessageAt: z.string().nullable(),
  createdAt: z.string(),
  resolvedAt: z.string().nullable(),
});
export type SupportTicketRow = z.infer<typeof supportTicketRowSchema>;
export function supportTicketFromRow(row: Record<string, unknown>): SupportTicketRow {
  return supportTicketRowSchema.parse({
    id: row.id,
    ticketNumber: row.ticket_number,
    orderId: row.order_id ?? null,
    topic: row.topic,
    status: row.status,
    lastMessageAt: row.last_message_at,
    lastStaffMessageAt: row.last_staff_message_at ?? null,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at ?? null,
  });
}

export const SUPPORT_MESSAGE_COLUMNS = 'id, ticket_id, author_kind, body, created_at';
export const supportMessageRowSchema = z.object({
  id: z.uuid(),
  ticketId: z.uuid(),
  authorKind: z.enum(['customer', 'staff']),
  body: z.string(),
  createdAt: z.string(),
});
export type SupportMessageRow = z.infer<typeof supportMessageRowSchema>;
export function supportMessageFromRow(row: Record<string, unknown>): SupportMessageRow {
  return supportMessageRowSchema.parse({
    id: row.id,
    ticketId: row.ticket_id,
    authorKind: row.author_kind,
    body: row.body,
    createdAt: row.created_at,
  });
}

export const SUPPORT_ATTACHMENT_COLUMNS = 'id, message_id, storage_path, content_type';

/** Staff: reply / internal note / status / assignee (admin-web). */
export const staffReplySchema = z.object({
  ticketId: z.uuid(),
  body: messageBody,
  internal: z.boolean().default(false),
});
export const updateTicketSchema = z.object({
  ticketId: z.uuid(),
  expectedVersion: z.coerce.number().int().min(1),
  status: supportTicketStatusSchema.optional(),
  assignee: z.uuid().nullable().optional(),
});

// -------------------------------------------------------- account deletion
export const ACCOUNT_DELETION_STATUSES = [
  'requested',
  'processing',
  'completed',
  'rejected',
  'withdrawn',
] as const;
export const accountDeletionStatusSchema = z.enum(ACCOUNT_DELETION_STATUSES);
export type AccountDeletionStatus = z.infer<typeof accountDeletionStatusSchema>;
export const ACCOUNT_DELETION_STATUS_LABELS: Record<AccountDeletionStatus, string> = {
  requested: 'Request received: we will review it shortly',
  processing: 'Your data is being removed',
  completed: 'Account deleted',
  rejected: 'Request not approved',
  withdrawn: 'Request withdrawn',
};

export const DELETION_BLOCKERS = [
  'active_order',
  'pending_refund',
  'wallet_balance',
  'milk_booked',
] as const;
export const deletionBlockerSchema = z.enum(DELETION_BLOCKERS);
export type DeletionBlocker = z.infer<typeof deletionBlockerSchema>;
export const DELETION_BLOCKER_MESSAGES: Record<DeletionBlocker, string> = {
  active_order:
    'You have an order in progress. You can delete your account after it is delivered or cancelled.',
  pending_refund:
    'A refund is still being processed. You can delete your account once it completes.',
  // Decision 82, design m2-app 28.
  wallet_balance:
    "We can't delete your account while your SAMKRUSHI wallet has money in it. Contact us and we'll pay the balance to you. Once your wallet is ₹0, you can delete your account.",
  // Decision 82, design m2-app 28.
  milk_booked:
    'You have milk booked. Cancel the remaining days first. Their amount goes to your wallet, and we pay it to you.',
};

/** What happens to the data (decision 46), shown before the customer confirms. */
export const ACCOUNT_DELETION_EXPLANATION = [
  'Your name, phone number, email, saved addresses, family members and support photos are removed, and you are signed out everywhere.',
  'Order, payment and refund records are kept without your personal details, because the law requires us to keep them.',
  'Our team reviews the request first. You can withdraw it until then.',
] as const;

export const requestAccountDeletionSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});
export const accountDeletionDataSchema = z.object({
  blockers: z.array(deletionBlockerSchema),
  request: z
    .object({
      id: z.uuid(),
      status: accountDeletionStatusSchema,
      createdAt: z.string(),
      decidedAt: z.string().nullable(),
      decisionNote: z.string().nullable(),
      completedAt: z.string().nullable(),
    })
    .nullable(),
});
export type AccountDeletionData = z.infer<typeof accountDeletionDataSchema>;
export const requestAccountDeletionDataSchema = z.object({
  outcome: z.enum(['requested', 'existing', 'blocked']),
  requestId: z.uuid().optional(),
  status: accountDeletionStatusSchema.optional(),
  blockers: z.array(deletionBlockerSchema),
});
export type RequestAccountDeletionData = z.infer<typeof requestAccountDeletionDataSchema>;

/** Minutes within which the customer must have re-verified with an OTP. */
export const DELETION_REAUTH_MINUTES = 10;

export const decideDeletionSchema = z
  .object({
    deletionId: z.uuid(),
    decision: z.enum(['approve', 'reject']),
    note: z.string().trim().max(300).optional().default(''),
    expectedVersion: z.coerce.number().int().min(1),
  })
  .refine((v) => v.decision === 'approve' || v.note.length >= 3, {
    message: 'Tell the customer why (at least 3 characters)',
    path: ['note'],
  });

// ------------------------------------------------------- COD reconciliation
export const recordCodDepositSchema = z
  .object({
    riderUserId: z.uuid('Choose a rider'),
    date: businessDateSchema,
    amountPaise: z
      .int('Enter the amount in rupees and paise')
      .refine((v) => v !== 0, 'Enter the amount received')
      .refine((v) => Math.abs(v) <= 100_000_000, 'Amount is too large'),
    note: z.string().trim().max(300).optional().default(''),
  })
  .refine((v) => v.amountPaise > 0 || v.note.length >= 3, {
    message: 'A correction needs a note',
    path: ['note'],
  });
export const closeCodDaySchema = z.object({
  riderUserId: z.uuid(),
  date: businessDateSchema,
  reason: z.string().trim().max(300).optional().default(''),
});
export const codRiderDaySchema = z.object({
  riderUserId: z.uuid(),
  name: z.string().nullable(),
  deliveries: z.int().min(0),
  collectedPaise: nonNegativePaiseSchema,
  depositedPaise: z.int(),
  variancePaise: z.int(),
  deposits: z.array(
    z.object({
      id: z.uuid(),
      amountPaise: z.int(),
      note: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
  closure: z
    .object({
      collectedPaise: z.int(),
      depositedPaise: z.int(),
      variancePaise: z.int(),
      varianceReason: z.string().nullable(),
      closedAt: z.string(),
    })
    .nullable(),
});
export type CodRiderDay = z.infer<typeof codRiderDaySchema>;
