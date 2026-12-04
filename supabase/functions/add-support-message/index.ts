import {
  addSupportMessageDataSchema,
  addSupportMessageSchema,
  toFieldErrors,
} from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { rateLimitBy } from '../_shared/checkout.ts';
import { customerClient, mapRpcError, readJson } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';
import { AttachmentError, verifyAttachments } from '../_shared/support.ts';

/**
 * POST /functions/v1/add-support-message — ticket owner (decision 43).
 * Body: { ticketId, body, attachmentIds? }. Reopens a resolved ticket;
 * closed tickets take no replies.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to reply.');
  const body = addSupportMessageSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Please check your message.',
      toFieldErrors(body.error),
    );
  }
  const service = serviceClient();
  const limited = await rateLimitBy(
    req,
    requestId,
    service,
    'rate_limit.support',
    'addMessage',
    caller.userId,
  );
  if (limited) return limited;

  try {
    await verifyAttachments(service, caller.userId, body.data.attachmentIds, requestId);
  } catch (e) {
    if (e instanceof AttachmentError) {
      return jsonError(req, requestId, 'VALIDATION_ERROR', e.message, [
        { field: 'attachmentIds', message: e.message },
      ]);
    }
    return jsonError(req, requestId, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
  }
  const { data, error } = await caller.client.rpc('customer_add_support_message', {
    p_ticket_id: body.data.ticketId,
    p_body: body.data.body,
    p_attachment_ids: body.data.attachmentIds,
    p_request_id: requestId,
  });
  if (error) {
    const mapped = mapRpcError(error);
    return jsonError(
      req,
      requestId,
      mapped.code,
      mapped.message,
      mapped.field ? [{ field: mapped.field, message: mapped.message }] : undefined,
    );
  }
  log('info', 'support_message_added', { requestId, attachments: body.data.attachmentIds.length });
  return jsonOk(req, requestId, addSupportMessageDataSchema.parse(data));
});
