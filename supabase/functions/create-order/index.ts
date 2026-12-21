import {
  checkoutQuoteSchema,
  createOrderDataSchema,
  createOrderRequestSchema,
  orderSummarySchema,
  type PaymentAction,
  toFieldErrors,
} from '@samkrushi/shared';
import { serviceClient } from '../_shared/catalog-service.ts';
import {
  ensureProviderOrder,
  hostedCheckoutAction,
  isProviderError,
  rateLimit,
  returnUrlAllowed,
} from '../_shared/checkout.ts';
import { customerClient, mapRpcError, readJson, rpcDetail } from '../_shared/customer.ts';
import { jsonError, jsonOk, log, preflight, requestIdFrom } from '../_shared/http.ts';
import { razorpayConfig } from '../_shared/razorpay.ts';

/**
 * POST /functions/v1/create-order — signed-in customer (master §4.3 steps 7–10).
 * Body: checkout request + { quoteId, idempotencyKey, returnUrl }.
 *
 * One transaction (customer JWT) revalidates against the quote, creates the
 * order + snapshots, reserves stock and slot, and debits the wallet part when
 * "Use wallet balance" is ticked (decision 106). Then, for the online part, the
 * Razorpay order is created on the server and a single-use hosted-checkout
 * session is issued; an order the wallet covers is confirmed already and
 * returns `none` with `wallet_paid`. If the provider order cannot be created
 * for a NEW order, the order is cancelled, its holds released and its wallet
 * part given back (compensation).
 *
 * Retrying with the same idempotency key returns the same order.
 * 409 QUOTE_CHANGED carries the new quote in `error.payload`.
 */
Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  const requestId = requestIdFrom(req);
  if (req.method !== 'POST') return jsonError(req, requestId, 'VALIDATION_ERROR', 'Use POST.');

  const caller = await customerClient(req);
  if (!caller) return jsonError(req, requestId, 'UNAUTHENTICATED', 'Sign in to place your order.');

  const body = createOrderRequestSchema.safeParse(await readJson(req));
  if (!body.success) {
    return jsonError(
      req,
      requestId,
      'VALIDATION_ERROR',
      'Please review your order.',
      toFieldErrors(body.error),
    );
  }
  const { quoteId, idempotencyKey, returnUrl, ...request } = body.data;
  if (!returnUrlAllowed(returnUrl)) {
    return jsonError(req, requestId, 'VALIDATION_ERROR', 'Unsupported return link.', [
      { field: 'returnUrl', message: 'Unsupported return link.' },
    ]);
  }
  const service = serviceClient();
  const limited = await rateLimit(req, requestId, service, 'createOrder', caller.userId);
  if (limited) return limited;

  const config = request.paymentMethod === 'online' ? razorpayConfig() : null;
  // Without the wallet the whole order is paid online, so refuse before placing it. With the
  // wallet, whether anything is left to pay online is known only once the order is placed.
  if (request.paymentMethod === 'online' && !config && !request.useWallet) {
    log('error', 'payment_provider_not_configured', { requestId });
    return jsonError(
      req,
      requestId,
      'SERVICE_UNAVAILABLE',
      'Online payment is not available right now.',
    );
  }

  const { data, error } = await caller.client.rpc('customer_create_order', {
    p_request: request,
    p_quote_id: quoteId,
    p_idempotency_key: idempotencyKey,
    p_request_id: requestId,
  });
  if (error) {
    const mapped = mapRpcError(error);
    if (mapped.code === 'INTERNAL_ERROR')
      log('error', 'create_order_failed', { requestId, sqlstate: error.code });
    return jsonError(req, requestId, mapped.code, mapped.message);
  }

  const result = data as { outcome: string; reason?: string; quote?: unknown; order?: unknown };
  if (result.outcome === 'quote_changed') {
    const quote = checkoutQuoteSchema.safeParse(result.quote);
    if (!quote.success) {
      log('error', 'create_order_quote_contract_mismatch', { requestId });
      return jsonError(req, requestId, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
    }
    log('info', 'create_order_quote_changed', { requestId, reason: result.reason });
    return jsonError(
      req,
      requestId,
      'QUOTE_CHANGED',
      'Your order changed. Please review it again.',
      undefined,
      {
        reason: result.reason,
        quote: quote.data,
      },
    );
  }

  const order = orderSummarySchema.parse(result.order);
  const outcome = result.outcome === 'existing' ? 'existing' : 'created';
  let paymentAction: PaymentAction;

  if (order.paymentMethod === 'cod') {
    paymentAction = { type: 'none', reason: 'cod_confirmed' };
  } else if (order.onlinePaise === 0 && order.walletPaise > 0) {
    paymentAction = { type: 'none', reason: 'wallet_paid' };
  } else if (order.paymentStatus !== 'pending') {
    paymentAction = { type: 'none', reason: 'already_paid' };
  } else if (order.status !== 'pending_payment') {
    paymentAction = { type: 'none', reason: 'order_closed' };
  } else if (!config) {
    log('error', 'payment_provider_not_configured', { requestId });
    if (outcome === 'created') {
      await service.rpc('service_cancel_unpaid_order', {
        p_order_id: order.id,
        p_reason: 'Payment could not be started',
      });
    }
    return jsonError(
      req,
      requestId,
      'SERVICE_UNAVAILABLE',
      'Online payment is not available right now. Nothing was charged.',
    );
  } else {
    const { data: payable, error: payableError } = await caller.client.rpc(
      'customer_payable_order',
      {
        p_order_id: order.id,
      },
    );
    if (payableError) {
      const reason = rpcDetail(payableError);
      paymentAction = {
        type: 'none',
        reason: reason === 'already_paid' ? 'already_paid' : 'order_closed',
      };
    } else {
      try {
        await ensureProviderOrder(
          service,
          config,
          payable as {
            orderId: string;
            orderNumber: string;
            amountPaise: number;
            currency: string;
            providerOrderId: string | null;
          },
        );
      } catch (providerError) {
        log('error', 'provider_order_failed', {
          requestId,
          kind: isProviderError(providerError) ? providerError.kind : 'internal',
        });
        if (outcome === 'created') {
          await service.rpc('service_cancel_unpaid_order', {
            p_order_id: order.id,
            p_reason: 'Payment could not be started',
          });
        }
        return jsonError(
          req,
          requestId,
          'SERVICE_UNAVAILABLE',
          "We couldn't start the payment. You have not been charged. Please try again.",
        );
      }
      const action = await hostedCheckoutAction(caller.client, order.id, returnUrl);
      if (!action) {
        log('error', 'checkout_session_failed', { requestId });
        return jsonError(
          req,
          requestId,
          'SERVICE_UNAVAILABLE',
          'Payment could not be opened. Try again from your order.',
        );
      }
      paymentAction = action;
    }
  }

  log('info', 'create_order', {
    requestId,
    outcome,
    method: order.paymentMethod,
    wallet: order.walletPaise > 0,
  });
  return jsonOk(req, requestId, createOrderDataSchema.parse({ outcome, order, paymentAction }));
});
