import { describe, expect, it } from 'vitest';
import {
  customerCancelOrderDataSchema,
  customerCancelOrderSchema,
  decideCancellationSchema,
  REFUND_STATUS_LABELS,
} from './checkout.ts';
import {
  accountDeletionDataSchema,
  addSupportMessageSchema,
  closeCodDaySchema,
  createSupportTicketSchema,
  createUploadUrlSchema,
  decideDeletionSchema,
  recordCodDepositSchema,
  supportTicketFromRow,
} from './support.ts';

const ID = '00000000-0000-4000-8000-0000000000aa';

describe('customer cancellation contracts', () => {
  it('needs text for "other" only', () => {
    expect(
      customerCancelOrderSchema.safeParse({ orderId: ID, reasonCode: 'ordered_by_mistake' })
        .success,
    ).toBe(true);
    expect(customerCancelOrderSchema.safeParse({ orderId: ID, reasonCode: 'other' }).success).toBe(
      false,
    );
    expect(
      customerCancelOrderSchema.safeParse({
        orderId: ID,
        reasonCode: 'other',
        reasonText: 'Moving house',
      }).success,
    ).toBe(true);
    expect(
      customerCancelOrderSchema.safeParse({ orderId: ID, reasonCode: 'refund_me' }).success,
    ).toBe(false);
  });

  it('turns blank text into null', () => {
    const parsed = customerCancelOrderSchema.parse({
      orderId: ID,
      reasonCode: 'change_items',
      reasonText: '  ',
    });
    expect(parsed.reasonText).toBeNull();
  });

  it('describes both outcomes', () => {
    expect(
      customerCancelOrderDataSchema.parse({ outcome: 'requested', orderId: ID, requestId: ID })
        .outcome,
    ).toBe('requested');
    expect(
      customerCancelOrderDataSchema.safeParse({
        outcome: 'cancelled',
        orderId: ID,
        paymentStatus: 'captured',
        refundId: ID,
        refundStatus: 'pending',
        walletPaise: 0,
      }).success,
    ).toBe(true);
  });

  it('says what went back to the wallet when the order was paid partly from it (decision 106)', () => {
    const cancelled = customerCancelOrderDataSchema.parse({
      outcome: 'cancelled',
      orderId: ID,
      paymentStatus: 'partially_refunded',
      refundId: ID,
      refundStatus: 'pending',
      walletPaise: 3000,
    });
    expect(cancelled.outcome === 'cancelled' && cancelled.walletPaise).toBe(3000);
    expect(
      customerCancelOrderDataSchema.safeParse({
        outcome: 'cancelled',
        orderId: ID,
        paymentStatus: 'voided',
        refundId: null,
        refundStatus: null,
      }).success,
    ).toBe(false);
  });

  it('requires a note to reject', () => {
    const base = { cancellationId: ID, expectedVersion: 1 };
    expect(decideCancellationSchema.safeParse({ ...base, decision: 'approve' }).success).toBe(true);
    expect(
      decideCancellationSchema.safeParse({ ...base, decision: 'reject', note: 'no' }).success,
    ).toBe(false);
    expect(
      decideCancellationSchema.safeParse({ ...base, decision: 'reject', note: 'Already packed' })
        .success,
    ).toBe(true);
  });

  it('uses the approved label for a cancelled refund (decision 48)', () => {
    expect(REFUND_STATUS_LABELS.cancelled).toBe('Refund cancelled');
  });
});

describe('support contracts', () => {
  it('accepts a ticket with up to 3 photos', () => {
    const ok = createSupportTicketSchema.parse({
      topic: 'missing_damaged',
      body: ' One bunch missing ',
      attachmentIds: [ID],
    });
    expect(ok.body).toBe('One bunch missing');
    expect(ok.orderId).toBeUndefined();
    expect(
      addSupportMessageSchema.safeParse({
        ticketId: ID,
        body: 'x',
        attachmentIds: [ID, ID, ID, ID],
      }).success,
    ).toBe(false);
    expect(createSupportTicketSchema.safeParse({ topic: 'complaint', body: 'x' }).success).toBe(
      false,
    );
    expect(createSupportTicketSchema.safeParse({ topic: 'other', body: '   ' }).success).toBe(
      false,
    );
  });

  it('allows only photos up to 5 MB', () => {
    expect(
      createUploadUrlSchema.safeParse({ contentType: 'image/webp', sizeBytes: 1000 }).success,
    ).toBe(true);
    expect(
      createUploadUrlSchema.safeParse({ contentType: 'application/pdf', sizeBytes: 1000 }).success,
    ).toBe(false);
    expect(
      createUploadUrlSchema.safeParse({ contentType: 'image/jpeg', sizeBytes: 5 * 1024 * 1024 + 1 })
        .success,
    ).toBe(false);
  });

  it('maps ticket rows', () => {
    const row = supportTicketFromRow({
      id: ID,
      ticket_number: 'SAM-TKT-000001',
      order_id: null,
      topic: 'payments_refunds',
      status: 'waiting_on_customer',
      last_message_at: '2026-12-04T10:00:00Z',
      created_at: '2026-12-04T09:00:00Z',
    });
    expect(row).toMatchObject({
      ticketNumber: 'SAM-TKT-000001',
      lastStaffMessageAt: null,
      resolvedAt: null,
    });
  });
});

describe('account deletion and COD contracts', () => {
  it('parses the deletion status', () => {
    expect(
      accountDeletionDataSchema.parse({ blockers: ['active_order'], request: null }).blockers,
    ).toEqual(['active_order']);
    expect(accountDeletionDataSchema.safeParse({ blockers: ['debt'], request: null }).success).toBe(
      false,
    );
  });

  it('requires a note to reject a deletion', () => {
    expect(
      decideDeletionSchema.safeParse({ deletionId: ID, decision: 'reject', expectedVersion: 1 })
        .success,
    ).toBe(false);
  });

  it('needs a note for a negative COD correction', () => {
    const base = { riderUserId: ID, date: '2026-12-04' };
    expect(recordCodDepositSchema.safeParse({ ...base, amountPaise: 5000 }).success).toBe(true);
    expect(recordCodDepositSchema.safeParse({ ...base, amountPaise: -500 }).success).toBe(false);
    expect(
      recordCodDepositSchema.safeParse({ ...base, amountPaise: -500, note: 'Counted twice' })
        .success,
    ).toBe(true);
    expect(recordCodDepositSchema.safeParse({ ...base, amountPaise: 0 }).success).toBe(false);
    expect(recordCodDepositSchema.safeParse({ ...base, amountPaise: 10.5 }).success).toBe(false);
    expect(closeCodDaySchema.parse({ ...base }).reason).toBe('');
  });
});
