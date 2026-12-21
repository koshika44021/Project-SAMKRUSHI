import { z } from 'zod';
import { businessDateSchema, formatBusinessDate } from './time.ts';

/**
 * Customer notifications (ADR-0017, decisions 50–52). The server queues
 * them; the dispatcher renders the text here. Copy names the order only:
 * never the delivery code, amounts, addresses or names (lock screens).
 */
export const NOTIFICATION_EVENTS = [
  'order_confirmed',
  'out_for_delivery',
  'delivered',
  'delivery_failed',
  'order_cancelled',
  'refund_processed',
  'payment_failed',
  // M2-5 (ADR-0021 §8): the last day of a delivered pack, push only (decision 68).
  'pack_ending',
  // M2-6 (ADR-0022 §10): milk and the wallet, push only (decision 108).
  'milk_booking_confirmed',
  'milk_out_for_delivery',
  'milk_delivery_failed',
  'wallet_credited',
] as const;
export const notificationEventSchema = z.enum(NOTIFICATION_EVENTS);
export type NotificationEvent = z.infer<typeof notificationEventSchema>;

/** Milk and wallet events: push only, about a booking, a day or a wallet entry (decision 108). */
export const MILK_NOTIFICATION_EVENTS = [
  'milk_booking_confirmed',
  'milk_out_for_delivery',
  'milk_delivery_failed',
  'wallet_credited',
] as const satisfies readonly NotificationEvent[];
export type MilkNotificationEvent = (typeof MILK_NOTIFICATION_EVENTS)[number];
export type OrderNotificationEvent = Exclude<NotificationEvent, MilkNotificationEvent>;
export function isMilkNotificationEvent(event: NotificationEvent): event is MilkNotificationEvent {
  return (MILK_NOTIFICATION_EVENTS as readonly string[]).includes(event);
}

export const NOTIFICATION_CHANNELS = ['push', 'sms'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/** Staff wording (System health, settings). */
export const NOTIFICATION_EVENT_LABELS: Record<NotificationEvent, string> = {
  order_confirmed: 'Order confirmed',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  delivery_failed: 'Delivery failed',
  order_cancelled: 'Order cancelled',
  refund_processed: 'Refund processed',
  payment_failed: 'Payment failed',
  pack_ending: 'Pack ends today',
  milk_booking_confirmed: 'Milk booking confirmed',
  milk_out_for_delivery: 'Milk out for delivery',
  milk_delivery_failed: 'Milk delivery failed',
  wallet_credited: 'Added to the wallet',
};

/** Android notification channel for order updates. */
export const ORDER_NOTIFICATION_CHANNEL = 'orders';

export const notificationPayloadSchema = z.object({
  orderId: z.uuid(),
  orderNumber: z.string().min(1).max(40),
  /** pack_ending only: the Settings › Packs text, with the pack name filled in when it was queued. */
  title: z.string().min(1).max(120).optional(),
  body: z.string().min(1).max(240).optional(),
});
export type NotificationPayload = z.infer<typeof notificationPayloadSchema>;

/** Wallet credits that send `wallet_credited` (a milk day, or a credit from SAMKRUSHI). */
export const WALLET_CREDIT_NOTIFIED_KINDS = [
  'milk_day_cancelled',
  'milk_day_changed',
  'milk_day_failed',
  'staff_credit',
] as const;

/** Milk and wallet payloads: the booking, the day or the wallet entry, never an amount. */
export const milkNotificationPayloadSchema = z.object({
  bookingId: z.uuid().optional(),
  bookingNumber: z.string().min(1).max(40).optional(),
  /** The day the notification is about (a booking's first day). */
  date: businessDateSchema.optional(),
  lastDate: businessDateSchema.optional(),
  /** A booking that pays for a changed day (ADR-0022 §5). */
  change: z.boolean().optional(),
  entryId: z.uuid().optional(),
  kind: z.enum(WALLET_CREDIT_NOTIFIED_KINDS).optional(),
});
export type MilkNotificationPayload = z.infer<typeof milkNotificationPayloadSchema>;

const PUSH_COPY: Record<OrderNotificationEvent, { title: string; body: (n: string) => string }> = {
  order_confirmed: { title: 'Order confirmed', body: (n) => `Order ${n} is confirmed.` },
  out_for_delivery: {
    title: 'Out for delivery',
    body: (n) => `Order ${n} is on its way. Open the app for your delivery code.`,
  },
  delivered: { title: 'Delivered', body: (n) => `Order ${n} was delivered. Enjoy!` },
  delivery_failed: {
    title: "We couldn't deliver your order",
    body: (n) => `Order ${n} wasn't delivered. Open the app for details.`,
  },
  order_cancelled: {
    title: 'Order cancelled',
    body: (n) => `Order ${n} was cancelled. Any refund shows on the order.`,
  },
  refund_processed: {
    title: 'Refund processed',
    body: (n) => `The refund for order ${n} has been processed.`,
  },
  payment_failed: {
    title: "Payment didn't go through",
    body: (n) => `Order ${n} is held for a short time. Tap to try again.`,
  },
  // Used only if a queued reminder has no text (design m2-app 14).
  pack_ending: {
    title: 'Your pack ends today',
    body: () => 'Running low on fresh produce? Order your next pack for tomorrow morning.',
  },
};

/**
 * Data the app receives with a push: enough to open the order, or for milk and the wallet the
 * booking (My milk or the wallet opens from the type), nothing more.
 */
export const pushDataSchema = z.object({
  type: notificationEventSchema,
  orderId: z.uuid().optional(),
  bookingId: z.uuid().optional(),
});
export type PushData = z.infer<typeof pushDataSchema>;

export interface PushMessage {
  title: string;
  body: string;
  data: PushData;
  channelId: string;
  sound: 'default';
  priority: 'high';
}

const dayOf = (payload: MilkNotificationPayload) =>
  payload.date ? formatBusinessDate(payload.date) : 'your day';

const WALLET_COPY: Record<
  (typeof WALLET_CREDIT_NOTIFIED_KINDS)[number],
  (p: MilkNotificationPayload) => string
> = {
  milk_day_cancelled: (p) =>
    `Your milk for ${dayOf(p)} is cancelled. Its amount is in your SAMKRUSHI wallet.`,
  milk_day_changed: (p) =>
    `Your milk for ${dayOf(p)} changed. The difference is in your SAMKRUSHI wallet.`,
  milk_day_failed: (p) =>
    `Your milk for ${dayOf(p)} wasn't delivered. Its amount is in your SAMKRUSHI wallet.`,
  staff_credit: () => 'SAMKRUSHI added money to your wallet. It pays for packs and milk.',
};

const MILK_PUSH_COPY: Record<
  MilkNotificationEvent,
  { title: string; body: (p: MilkNotificationPayload) => string }
> = {
  milk_booking_confirmed: {
    title: 'Milk booked',
    body: (p) =>
      p.change
        ? `Your change for ${dayOf(p)} is confirmed.`
        : `Booking ${p.bookingNumber ?? ''} is confirmed. Your days are in My milk.`,
  },
  milk_out_for_delivery: {
    title: 'Milk on its way',
    body: (p) => `Your milk for ${dayOf(p)} is on its way. Open the app for your delivery code.`,
  },
  milk_delivery_failed: {
    title: "We couldn't deliver your milk",
    body: (p) => `Your milk for ${dayOf(p)} wasn't delivered. Open the app for details.`,
  },
  wallet_credited: {
    title: 'Added to your wallet',
    body: (p) => (p.kind ? WALLET_COPY[p.kind](p) : 'Money was added to your SAMKRUSHI wallet.'),
  },
};

/** A milk or wallet push (decision 108); tapping it opens My milk or the wallet. */
export function milkPushMessage(
  event: MilkNotificationEvent,
  payload: MilkNotificationPayload,
): PushMessage {
  const copy = MILK_PUSH_COPY[event];
  return {
    title: copy.title,
    body: copy.body(payload),
    data: { type: event, ...(payload.bookingId ? { bookingId: payload.bookingId } : {}) },
    channelId: ORDER_NOTIFICATION_CHANNEL,
    sound: 'default',
    priority: 'high',
  };
}

export function pushMessage(
  event: OrderNotificationEvent,
  payload: NotificationPayload,
): PushMessage {
  const copy = PUSH_COPY[event];
  // The pack reminder's text is set in Settings › Packs and filled when it is queued.
  const own: Pick<NotificationPayload, 'title' | 'body'> = event === 'pack_ending' ? payload : {};
  return {
    title: own.title ?? copy.title,
    body: own.body ?? copy.body(payload.orderNumber),
    data: { type: event, orderId: payload.orderId },
    channelId: ORDER_NOTIFICATION_CHANNEL,
    sound: 'default',
    priority: 'high',
  };
}

// ------------------------------------------------------------------ SMS
export const smsTemplateSchema = z
  .object({ templateId: z.string().min(1).max(64), text: z.string().min(1).max(500) })
  .strict();
export const smsTemplatesSchema = z.partialRecord(notificationEventSchema, smsTemplateSchema);
export type SmsTemplates = z.infer<typeof smsTemplatesSchema>;

/** Variables a template may use (order number only, decision 50). */
export const SMS_TEMPLATE_VARIABLES = ['orderNumber'] as const;

/**
 * Fills `{orderNumber}`. Any other `{variable}` is an error: DLT templates
 * must match exactly, and nothing else may leak into an SMS.
 */
export function renderSmsTemplate(text: string, payload: NotificationPayload): string {
  return text.replace(/\{([A-Za-z]+)\}/g, (_, name: string) => {
    if (name === 'orderNumber') return payload.orderNumber;
    throw new Error(`Unknown SMS template variable: ${name}`);
  });
}

/** Channel policy per event (`notification.policy`, decision 50). */
export const notificationPolicySchema = z
  .object(
    Object.fromEntries(
      NOTIFICATION_EVENTS.map((event) => [
        event,
        z.object({ push: z.boolean(), sms: z.boolean() }).strict(),
      ]),
    ) as Record<NotificationEvent, z.ZodObject<{ push: z.ZodBoolean; sms: z.ZodBoolean }>>,
  )
  .strict()
  .refine((policy) => !policy.pack_ending.sms, {
    message: 'The pack reminder is a push notification only (decision 68)',
    path: ['pack_ending', 'sms'],
  })
  .superRefine((policy, ctx) => {
    for (const event of MILK_NOTIFICATION_EVENTS) {
      if (policy[event].sms) {
        ctx.addIssue({
          code: 'custom',
          message: 'Milk and wallet notifications are push only (decision 108)',
          path: [event, 'sms'],
        });
      }
    }
  });

// ------------------------------------------------------------ push tokens
export const EXPO_PUSH_TOKEN = /^(Exponent|Expo)PushToken\[[A-Za-z0-9_-]{8,200}\]$/;
export const registerPushTokenSchema = z.object({
  token: z.string().regex(EXPO_PUSH_TOKEN, 'Not a push token'),
  platform: z.enum(['android', 'ios']),
});
export type RegisterPushTokenInput = z.infer<typeof registerPushTokenSchema>;
export const revokePushTokenSchema = z.object({
  token: z.string().regex(EXPO_PUSH_TOKEN, 'Not a push token'),
  reason: z.enum(['logout', 'permission_revoked']).default('logout'),
});
export const registerPushTokenDataSchema = z.object({ registered: z.literal(true) });
export const revokePushTokenDataSchema = z.object({ revoked: z.boolean() });

// ------------------------------------------------------------ Expo tickets
/** One push ticket from the Expo push API (`data[]`). */
export const expoPushTicketSchema = z.union([
  z.object({ status: z.literal('ok'), id: z.string() }),
  z.object({
    status: z.literal('error'),
    message: z.string().optional(),
    details: z.object({ error: z.string().optional() }).loose().optional(),
  }),
]);
export type ExpoPushTicket = z.infer<typeof expoPushTicketSchema>;

export type TicketOutcome = 'sent' | 'device_not_registered' | 'retry' | 'failed';

/**
 * Expo ticket → what the dispatcher does. `DeviceNotRegistered` deactivates
 * the token; rate limits retry; credential and size errors won't fix
 * themselves, so they fail.
 */
export function classifyExpoTicket(ticket: ExpoPushTicket): TicketOutcome {
  if (ticket.status === 'ok') return 'sent';
  switch (ticket.details?.error) {
    case 'DeviceNotRegistered':
      return 'device_not_registered';
    case 'MessageRateExceeded':
      return 'retry';
    case 'MessageTooBig':
    case 'InvalidCredentials':
    case 'MismatchSenderId':
      return 'failed';
    default:
      return 'retry';
  }
}
