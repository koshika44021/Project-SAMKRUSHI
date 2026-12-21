import {
  isMilkNotificationEvent,
  milkNotificationPayloadSchema,
  milkPushMessage,
  notificationEventSchema,
  notificationPayloadSchema,
  pushMessage,
  smsTemplatesSchema,
} from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { jsonError, jsonOk, log, requestIdFrom } from '../_shared/http.ts';
import { cronAuthorized, finishJob, startJob } from '../_shared/jobs.ts';
import { notifyConfig, type Outcome, sendPush, sendSms } from '../_shared/notify.ts';

/**
 * POST /functions/v1/dispatch-outbox — scheduled (pg_cron, every minute),
 * `x-cron-secret` only (master §13.1, ADR-0017). Claims due outbox rows,
 * sends push (Expo) or SMS (gateway), and records each outcome; failures
 * back off 1, 2, 4, 8 minutes and become final after 5 attempts. Nothing
 * here changes orders, payments or refunds. Single-flight; every run is
 * recorded in scheduled_job_runs.
 */
const JOB = 'dispatch-outbox';
const BATCH = 100;

interface OutboxRow {
  id: string;
  event_type: string;
  channel: 'push' | 'sms';
  user_id: string;
  payload: unknown;
}

Deno.serve(async (req) => {
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');
  if (!cronAuthorized(req)) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Not authorised.');

  const db = serviceClient();
  const runId = await startJob(db, JOB, requestId);
  if (!runId) return jsonOk(req, requestId, { skipped: true, reason: 'already running' });
  const counts = { claimed: 0, sent: 0, skipped: 0, failed: 0, retried: 0, tokensDeactivated: 0 };

  try {
    const config = notifyConfig();
    const { data, error } = await db.rpc('service_claim_notifications', { p_limit: BATCH });
    if (error) throw new Error(`claim failed: ${error.code}`);
    const rows = (data ?? []) as OutboxRow[];
    counts.claimed = rows.length;

    let templates: ReturnType<typeof smsTemplatesSchema.parse> = {};
    if (rows.some((r) => r.channel === 'sms')) {
      const { data: setting } = await db
        .from('app_settings')
        .select('value')
        .eq('key', 'notification.sms_templates')
        .maybeSingle();
      const parsed = smsTemplatesSchema.safeParse(setting?.value ?? {});
      if (parsed.success) templates = parsed.data;
      else log('error', 'sms_templates_invalid', { requestId });
    }

    for (const row of rows) {
      let result: Outcome;
      try {
        const event = notificationEventSchema.safeParse(row.event_type);
        const deactivate = async (token: string) => {
          await db.rpc('service_deactivate_push_token', { p_token: token });
          counts.tokensDeactivated += 1;
        };
        const recipientOf = async () => {
          const { data: recipient, error: recipientError } = await db.rpc(
            'service_notification_recipient',
            { p_user: row.user_id },
          );
          if (recipientError) throw new Error(`recipient failed: ${recipientError.code}`);
          return recipient as { tokens: string[]; phone: string | null };
        };
        if (!event.success) {
          result = { outcome: 'failed', error: 'invalid notification row' };
        } else if (isMilkNotificationEvent(event.data)) {
          // Milk and wallet notifications are push only (decision 108).
          const payload = milkNotificationPayloadSchema.safeParse(row.payload);
          result =
            !payload.success || row.channel !== 'push'
              ? { outcome: 'failed', error: 'invalid notification row' }
              : await sendPush(
                  config,
                  (await recipientOf()).tokens,
                  milkPushMessage(event.data, payload.data),
                  deactivate,
                );
        } else {
          const payload = notificationPayloadSchema.safeParse(row.payload);
          if (!payload.success) {
            result = { outcome: 'failed', error: 'invalid notification row' };
          } else {
            const target = await recipientOf();
            result =
              row.channel === 'push'
                ? await sendPush(
                    config,
                    target.tokens,
                    pushMessage(event.data, payload.data),
                    deactivate,
                  )
                : await sendSms(config, target.phone, templates[event.data], payload.data);
          }
        }
      } catch {
        result = { outcome: 'retry', error: 'dispatcher error' };
      }

      const { data: status, error: finishError } = await db.rpc('service_finish_notification', {
        p_id: row.id,
        p_outcome: result.outcome,
        ...(result.error ? { p_error: result.error } : {}),
        ...(result.reference ? { p_reference: result.reference } : {}),
      });
      if (finishError) throw new Error(`finish failed: ${finishError.code}`);
      if (status === 'sent') counts.sent += 1;
      else if (status === 'skipped') counts.skipped += 1;
      else if (status === 'failed') counts.failed += 1;
      else counts.retried += 1;
    }

    await finishJob(db, runId, 'succeeded', counts);
    if (counts.claimed) log('info', 'job_finished', { requestId, job: JOB, ...counts });
    return jsonOk(req, requestId, counts);
  } catch (e) {
    const message = e instanceof Error ? e.message : 'unknown error';
    await finishJob(db, runId, 'failed', counts, message);
    log('error', 'job_failed', { requestId, job: JOB, error: message });
    return jsonError(req, requestId, 'INTERNAL_ERROR', 'Dispatch failed.');
  }
});
