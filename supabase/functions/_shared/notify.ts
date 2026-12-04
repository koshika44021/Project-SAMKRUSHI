import {
  classifyExpoTicket,
  expoPushTicketSchema,
  type NotificationPayload,
  type PushMessage,
  renderSmsTemplate,
} from '@samkrushi/shared';
import { z } from 'zod';

/**
 * Notification channels for dispatch-outbox (ADR-0017). Push goes to the
 * Expo push API; SMS goes to a provider-neutral HTTP gateway until the
 * founders choose a provider (decision 51). Tokens and phone numbers are
 * never logged or returned in errors.
 */
export type Outcome = {
  outcome: 'sent' | 'skipped' | 'failed' | 'retry';
  error?: string;
  reference?: string;
};

export interface NotifyConfig {
  expoPushUrl: string;
  expoAccessToken: string | null;
  sms: { provider: 'none' } | { provider: 'http'; url: string | null; apiKey: string | null };
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const TIMEOUT_MS = 10_000;

export function notifyConfig(): NotifyConfig {
  const provider = (Deno.env.get('SMS_PROVIDER') ?? 'none').trim().toLowerCase();
  return {
    expoPushUrl: Deno.env.get('EXPO_PUSH_URL')?.trim() || EXPO_PUSH_URL,
    expoAccessToken: Deno.env.get('EXPO_ACCESS_TOKEN')?.trim() || null,
    sms:
      provider === 'http'
        ? {
            provider: 'http',
            url: Deno.env.get('SMS_API_URL')?.trim() || null,
            apiKey: Deno.env.get('SMS_API_KEY')?.trim() || null,
          }
        : { provider: 'none' },
  };
}

const expoResponseSchema = z.object({ data: z.array(expoPushTicketSchema) });

/**
 * Sends one message to every active device of the customer. Sent if any
 * device accepted it; tokens Expo reports as not registered are passed to
 * `deactivate`.
 */
export async function sendPush(
  config: NotifyConfig,
  tokens: string[],
  message: PushMessage,
  deactivate: (token: string) => Promise<void>,
): Promise<Outcome> {
  if (tokens.length === 0) return { outcome: 'skipped', error: 'no device registered' };
  let response: Response;
  try {
    response = await fetch(config.expoPushUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(config.expoAccessToken ? { Authorization: `Bearer ${config.expoAccessToken}` } : {}),
      },
      body: JSON.stringify(tokens.map((to) => ({ to, ...message }))),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { outcome: 'retry', error: 'push service unreachable' };
  }
  if (response.status === 429 || response.status >= 500) {
    return { outcome: 'retry', error: `push service HTTP ${response.status}` };
  }
  if (!response.ok) return { outcome: 'failed', error: `push service HTTP ${response.status}` };
  const parsed = expoResponseSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success || parsed.data.data.length !== tokens.length) {
    return { outcome: 'retry', error: 'unexpected push service response' };
  }

  const sent: string[] = [];
  let retry = false;
  let unregistered = 0;
  for (const [index, ticket] of parsed.data.data.entries()) {
    const result = classifyExpoTicket(ticket);
    if (result === 'sent' && ticket.status === 'ok') sent.push(ticket.id);
    else if (result === 'device_not_registered') {
      unregistered += 1;
      await deactivate(tokens[index] ?? '');
    } else if (result === 'retry') retry = true;
  }
  if (sent.length) return { outcome: 'sent', reference: sent.join(',').slice(0, 200) };
  if (unregistered === tokens.length) return { outcome: 'skipped', error: 'no active device' };
  return retry
    ? { outcome: 'retry', error: 'push not accepted yet' }
    : { outcome: 'failed', error: 'push rejected by the provider' };
}

/** Sends one templated SMS through the configured gateway. */
export async function sendSms(
  config: NotifyConfig,
  phone: string | null,
  template: { templateId: string; text: string } | undefined,
  payload: NotificationPayload,
): Promise<Outcome> {
  if (config.sms.provider === 'none') return { outcome: 'skipped', error: 'SMS is switched off' };
  if (!config.sms.url || !config.sms.apiKey)
    return { outcome: 'failed', error: 'SMS gateway not configured' };
  if (!phone) return { outcome: 'skipped', error: 'no phone number' };
  if (!template) return { outcome: 'failed', error: 'no SMS template for this event' };
  let text: string;
  try {
    text = renderSmsTemplate(template.text, payload);
  } catch {
    return { outcome: 'failed', error: 'SMS template uses an unknown variable' };
  }
  let response: Response;
  try {
    response = await fetch(config.sms.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.sms.apiKey}` },
      body: JSON.stringify({
        to: phone,
        templateId: template.templateId,
        text,
        variables: { orderNumber: payload.orderNumber },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { outcome: 'retry', error: 'SMS gateway unreachable' };
  }
  if (response.status === 429 || response.status >= 500) {
    return { outcome: 'retry', error: `SMS gateway HTTP ${response.status}` };
  }
  if (!response.ok) return { outcome: 'failed', error: `SMS gateway HTTP ${response.status}` };
  const body = (await response.json().catch(() => null)) as { id?: unknown } | null;
  return {
    outcome: 'sent',
    ...(typeof body?.id === 'string' ? { reference: body.id.slice(0, 200) } : {}),
  };
}
