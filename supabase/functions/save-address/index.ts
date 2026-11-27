import { saveAddressDataSchema, saveAddressRequestSchema, toFieldErrors } from '@samkrushi/shared';
import { customerClient, mapRpcError, readJson } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';

/**
 * POST /functions/v1/save-address — signed-in customer.
 * Body: { action: "create", address } | { action: "update", addressId,
 * expectedVersion, address } | { action: "set_default", addressId }.
 * Runs with the caller's JWT: the database acts on auth.uid() only, reruns the
 * serviceability check on every save and stores the result (ADR-0013).
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to save addresses.');

  const body = saveAddressRequestSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Please correct the highlighted fields.',
      toFieldErrors(body.error),
    );
  }
  const input = body.data;

  const { data, error } =
    input.action === 'set_default'
      ? await caller.client.rpc('customer_set_default_address', {
          p_address_id: input.addressId,
          p_request_id: requestId,
        })
      : await caller.client.rpc('customer_save_address', {
          p_address_id: input.action === 'update' ? input.addressId : null,
          p_expected_version: input.action === 'update' ? input.expectedVersion : null,
          p_label: input.address.label,
          p_recipient_name: input.address.recipientName,
          p_contact_phone: input.address.contactPhone,
          p_line1: input.address.line1,
          p_line2: input.address.line2 ?? null,
          p_landmark: input.address.landmark ?? null,
          p_locality: input.address.locality,
          p_city: input.address.city,
          p_state: input.address.state,
          p_pin_code: input.address.pinCode,
          p_make_default: input.address.makeDefault,
          p_request_id: requestId,
        });
  if (error) {
    const mapped = mapRpcError(error);
    if (mapped.code === 'INTERNAL_ERROR')
      log('error', 'save_address_failed', { requestId, sqlstate: error.code });
    return jsonError(
      req,
      requestId,
      mapped.code,
      mapped.message,
      mapped.field ? [{ field: mapped.field, message: mapped.message }] : undefined,
    );
  }
  log('info', 'save_address', { requestId, action: input.action });
  return jsonOk(req, requestId, saveAddressDataSchema.parse(data));
});
