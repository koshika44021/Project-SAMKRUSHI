import { z } from 'zod';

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
] as const;
export const notificationEventSchema = z.enum(NOTIFICATION_EVENTS);
export type NotificationEvent = z.infer<typeof notificationEventSchema>;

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

const PUSH_COPY: Record<NotificationEvent, { title: string; body: (n: string) => string }> = {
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

/** Data the app receives with a push: enough to open the order, nothing more. */
export const pushDataSchema = z.object({
  type: notificationEventSchema,
  orderId: z.uuid(),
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

export function pushMessage(event: NotificationEvent, payload: NotificationPayload): PushMessage {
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
