import { createUploadUrlDataSchema, createUploadUrlSchema, toFieldErrors } from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import { rateLimitBy } from '../_shared/checkout.ts';
import { customerClient, mapRpcError, readJson } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';
import { SUPPORT_BUCKET } from '../_shared/support.ts';

/**
 * POST /functions/v1/create-upload-url — signed-in customer (decision 44).
 * Body: { contentType, sizeBytes }. Registers a pending attachment at
 * `<user id>/<attachment id>` and returns a single-use signed upload URL
 * (+ token for supabase-js uploadToSignedUrl). The photo is checked and
 * cleaned when a message attaches it (add-support-message).
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to add photos.');
  const body = createUploadUrlSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Use a JPEG, PNG or WebP photo up to 5 MB.',
      toFieldErrors(body.error),
    );
  }
  const service = serviceClient();
  const limited = await rateLimitBy(
    req,
    requestId,
    service,
    'rate_limit.support',
    'uploadUrl',
    caller.userId,
  );
  if (limited) return limited;

  const { data, error } = await caller.client.rpc('customer_register_support_upload', {
    p_content_type: body.data.contentType,
    p_size_bytes: body.data.sizeBytes,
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
  const slot = data as { attachmentId: string; path: string };
  const signed = await service.storage.from(SUPPORT_BUCKET).createSignedUploadUrl(slot.path);
  if (signed.error || !signed.data) {
    log('error', 'signed_upload_failed', { requestId });
    return jsonError(req, requestId, 'SERVICE_UNAVAILABLE', 'Photos cannot be added right now.');
  }
  // The runtime's internal URL is not reachable by apps: use the public one.
  const publicBase = (
    Deno.env.get('PUBLIC_SUPABASE_URL') ??
    Deno.env.get('SUPABASE_URL') ??
    ''
  ).replace(/\/$/, '');
  const signedUrl = new URL(signed.data.signedUrl);
  const uploadUrl = `${publicBase}${signedUrl.pathname.replace(/^.*\/storage\/v1/, '/storage/v1')}${signedUrl.search}`;
  log('info', 'support_upload_url', { requestId });
  return jsonOk(
    req,
    requestId,
    createUploadUrlDataSchema.parse({
      attachmentId: slot.attachmentId,
      uploadUrl,
      token: signed.data.token,
      path: slot.path,
      bucket: SUPPORT_BUCKET,
    }),
  );
});
