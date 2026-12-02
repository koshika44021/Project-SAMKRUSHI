/**
 * LOCAL Razorpay stand-in (ADR-0014). DEV / TEST ONLY — never deploy.
 *
 * Implements the Razorpay REST endpoints SAMKRUSHI uses, with Basic auth
 * (key id + secret), and sends webhooks signed exactly like Razorpay
 * (hex HMAC-SHA256 of the raw body, `X-Razorpay-Signature`, unique
 * `X-Razorpay-Event-Id`). Edge Functions talk to it through
 * RAZORPAY_API_BASE_URL, so the real integration code path is exercised.
 *
 *   POST /v1/orders                      create order
 *   GET  /v1/orders/:id                  fetch order
 *   GET  /v1/orders/:id/payments         payments of an order
 *   POST /v1/payments/:id/refund         create refund
 *   GET  /v1/payments/:id/refunds        refunds of a payment
 *   GET  /v1/refunds/:id                 fetch refund
 *
 * Dev controls (used by the hosted page simulator and integration tests):
 *   POST /_dev/orders/:id/pay   { outcome: success | success_no_webhook | failure, amount?, duplicateWebhook? }
 *   POST /_dev/fail-next        { pathPattern, status, times? }   inject provider failures
 *   POST /_dev/config           { refundMode?: webhook | silent, webhookUrl?, webhookDelayMs? }
 *   POST /_dev/webhooks/replay  { eventId }                       resend a sent webhook (duplicate delivery)
 *   POST /_dev/reset            GET /_dev/state
 *
 * Run: `pnpm dev:payments` (node tools/razorpay-mock/server.ts).
 */
import { createHmac, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';

export interface MockOptions {
  port?: number;
  host?: string;
  keyId?: string;
  keySecret?: string;
  webhookSecret?: string;
  webhookUrl?: string;
  webhookDelayMs?: number;
  log?: boolean;
}

type Json = Record<string, unknown>;

interface SentWebhook {
  eventId: string;
  event: string;
  body: string;
  status: number | null;
}

interface State {
  orders: Map<string, Json>;
  payments: Map<string, Json>;
  refunds: Map<string, Json>;
  failures: { pattern: RegExp; status: number; remaining: number }[];
  webhooks: SentWebhook[];
  refundMode: 'webhook' | 'silent';
  webhookUrl: string;
  webhookDelayMs: number;
  requests: { method: string; path: string }[];
}

const id = (prefix: string) => `${prefix}_${randomBytes(7).toString('hex').toUpperCase()}`;
const now = () => Math.floor(Date.now() / 1000);

export interface RazorpayMock {
  url: string;
  server: Server;
  state: State;
  close: () => Promise<void>;
}

export async function startRazorpayMock(options: MockOptions = {}): Promise<RazorpayMock> {
  const keyId = options.keyId ?? process.env.RAZORPAY_KEY_ID ?? 'rzp_test_DEVMOCK';
  const keySecret = options.keySecret ?? process.env.RAZORPAY_KEY_SECRET ?? 'dev-mock-key-secret';
  const webhookSecret =
    options.webhookSecret ?? process.env.RAZORPAY_WEBHOOK_SECRET ?? 'dev-mock-webhook-secret';
  const expectedAuth = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
  const log = options.log ?? false;

  const state: State = {
    orders: new Map(),
    payments: new Map(),
    refunds: new Map(),
    failures: [],
    webhooks: [],
    refundMode: 'webhook',
    webhookUrl:
      options.webhookUrl ??
      process.env.RAZORPAY_MOCK_WEBHOOK_URL ??
      'http://127.0.0.1:54321/functions/v1/razorpay-webhook',
    webhookDelayMs: options.webhookDelayMs ?? 0,
    requests: [],
  };

  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const providerError = (res: ServerResponse, status: number, description: string) =>
    send(res, status, { error: { code: 'BAD_REQUEST_ERROR', description, source: 'mock' } });

  const readBody = async (req: IncomingMessage): Promise<Json> => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const text = Buffer.concat(chunks).toString('utf8');
    if (!text) return {};
    try {
      return JSON.parse(text) as Json;
    } catch {
      return {};
    }
  };

  const deliver = async (event: string, payload: Json): Promise<SentWebhook> => {
    const eventId = id('evt');
    const body = JSON.stringify({
      entity: 'event',
      account_id: 'acc_DEVMOCK',
      event,
      contains: Object.keys(payload),
      payload,
      created_at: now(),
    });
    const sent: SentWebhook = { eventId, event, body, status: null };
    state.webhooks.push(sent);
    await post(sent);
    return sent;
  };

  const post = async (sent: SentWebhook) => {
    if (state.webhookDelayMs > 0) await new Promise((r) => setTimeout(r, state.webhookDelayMs));
    try {
      const response = await fetch(state.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Razorpay-Signature': createHmac('sha256', webhookSecret)
            .update(sent.body)
            .digest('hex'),
          'X-Razorpay-Event-Id': sent.eventId,
        },
        body: sent.body,
      });
      sent.status = response.status;
    } catch {
      sent.status = 0;
    }
    if (log) console.log(`[razorpay-mock] webhook ${sent.event} → ${sent.status}`);
  };

  const paymentsOf = (orderId: string) =>
    [...state.payments.values()].filter((p) => p.order_id === orderId);

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://mock');
    const path = url.pathname;
    const method = req.method ?? 'GET';
    state.requests.push({ method, path });
    if (log) console.log(`[razorpay-mock] ${method} ${path}`);

    // ---------------------------------------------------------- dev controls
    if (path.startsWith('/_dev/')) {
      const body = await readBody(req);
      if (path === '/_dev/reset' && method === 'POST') {
        state.orders.clear();
        state.payments.clear();
        state.refunds.clear();
        state.failures = [];
        state.webhooks = [];
        state.requests = [];
        state.refundMode = 'webhook';
        state.webhookDelayMs = 0;
        return send(res, 200, { ok: true });
      }
      if (path === '/_dev/state' && method === 'GET') {
        return send(res, 200, {
          orders: [...state.orders.values()],
          payments: [...state.payments.values()],
          refunds: [...state.refunds.values()],
          webhooks: state.webhooks.map(({ eventId, event, status }) => ({
            eventId,
            event,
            status,
          })),
          requests: state.requests,
        });
      }
      if (path === '/_dev/config' && method === 'POST') {
        if (body.refundMode === 'webhook' || body.refundMode === 'silent')
          state.refundMode = body.refundMode;
        if (typeof body.webhookUrl === 'string') state.webhookUrl = body.webhookUrl;
        if (typeof body.webhookDelayMs === 'number') state.webhookDelayMs = body.webhookDelayMs;
        return send(res, 200, { ok: true });
      }
      if (path === '/_dev/fail-next' && method === 'POST') {
        state.failures.push({
          pattern: new RegExp(String(body.pathPattern ?? '.*')),
          status: Number(body.status ?? 500),
          remaining: Number(body.times ?? 1),
        });
        return send(res, 200, { ok: true });
      }
      if (path === '/_dev/webhooks/replay' && method === 'POST') {
        const sent = state.webhooks.find((w) => w.eventId === body.eventId);
        if (!sent) return send(res, 404, { error: 'unknown event' });
        await post(sent);
        return send(res, 200, { eventId: sent.eventId, status: sent.status });
      }
      const pay = path.match(/^\/_dev\/orders\/([A-Za-z0-9_]+)\/pay$/);
      if (pay && method === 'POST') {
        const order = state.orders.get(pay[1] ?? '');
        if (!order) return send(res, 404, { error: 'unknown order' });
        const outcome = String(body.outcome ?? 'success');
        const amount = typeof body.amount === 'number' ? body.amount : (order.amount as number);
        const payment: Json = {
          id: id('pay'),
          entity: 'payment',
          amount,
          currency: order.currency,
          status: outcome === 'failure' ? 'failed' : 'captured',
          order_id: order.id,
          method: 'upi',
          captured: outcome !== 'failure',
          email: 'dev-customer@example.invalid',
          contact: '+910000000000',
          error_code: outcome === 'failure' ? 'BAD_REQUEST_ERROR' : null,
          error_description: outcome === 'failure' ? 'DEV simulated payment failure' : null,
          created_at: now(),
        };
        state.payments.set(payment.id as string, payment);
        order.attempts = (order.attempts as number) + 1;
        if (outcome !== 'failure') {
          order.status = 'paid';
          order.amount_paid = amount;
          order.amount_due = 0;
        }
        const events: SentWebhook[] = [];
        if (outcome === 'failure') {
          events.push(await deliver('payment.failed', { payment: { entity: payment } }));
        } else if (outcome === 'success') {
          events.push(await deliver('payment.captured', { payment: { entity: payment } }));
          if (body.duplicateWebhook === true) {
            const first = events[0];
            if (first) await post(first);
          }
          events.push(
            await deliver('order.paid', { payment: { entity: payment }, order: { entity: order } }),
          );
        }
        return send(res, 200, {
          paymentId: payment.id,
          webhooks: events.map((e) => ({ eventId: e.eventId, event: e.event, status: e.status })),
        });
      }
      return send(res, 404, { error: 'unknown dev route' });
    }

    // ------------------------------------------------------------- REST API
    if (req.headers.authorization !== expectedAuth) {
      return send(res, 401, {
        error: { code: 'BAD_REQUEST_ERROR', description: 'Authentication failed' },
      });
    }
    const injected = state.failures.find(
      (f) => f.remaining > 0 && f.pattern.test(`${method} ${path}`),
    );
    if (injected) {
      injected.remaining -= 1;
      return providerError(res, injected.status, 'DEV injected provider failure');
    }
    const body = method === 'POST' ? await readBody(req) : {};

    if (path === '/v1/orders' && method === 'POST') {
      const amount = body.amount;
      if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 100) {
        return providerError(res, 400, 'The amount must be atleast INR 1.00');
      }
      if (body.currency !== 'INR') return providerError(res, 400, 'Currency is not supported');
      if (typeof body.receipt === 'string' && body.receipt.length > 40) {
        return providerError(
          res,
          400,
          'receipt: The receipt may not be greater than 40 characters.',
        );
      }
      const order: Json = {
        id: id('order'),
        entity: 'order',
        amount,
        amount_paid: 0,
        amount_due: amount,
        currency: body.currency,
        receipt: body.receipt ?? null,
        status: 'created',
        attempts: 0,
        notes: body.notes ?? {},
        created_at: now(),
      };
      state.orders.set(order.id as string, order);
      return send(res, 200, order);
    }

    const orderMatch = path.match(/^\/v1\/orders\/([A-Za-z0-9_]+)(\/payments)?$/);
    if (orderMatch && method === 'GET') {
      const order = state.orders.get(orderMatch[1] ?? '');
      if (!order) return providerError(res, 400, 'The id provided does not exist');
      if (!orderMatch[2]) return send(res, 200, order);
      const items = paymentsOf(order.id as string);
      return send(res, 200, { entity: 'collection', count: items.length, items });
    }

    const refundCreate = path.match(/^\/v1\/payments\/([A-Za-z0-9_]+)\/refund$/);
    if (refundCreate && method === 'POST') {
      const payment = state.payments.get(refundCreate[1] ?? '');
      if (!payment || (payment.status !== 'captured' && payment.status !== 'refunded')) {
        return providerError(res, 400, 'The payment has not been captured');
      }
      const refunded = [...state.refunds.values()]
        .filter((r) => r.payment_id === payment.id && r.status !== 'failed')
        .reduce((sum, r) => sum + (r.amount as number), 0);
      const amount =
        typeof body.amount === 'number' ? body.amount : (payment.amount as number) - refunded;
      if (amount <= 0 || amount + refunded > (payment.amount as number)) {
        return providerError(
          res,
          400,
          'The refund amount provided is greater than amount captured',
        );
      }
      const refund: Json = {
        id: id('rfnd'),
        entity: 'refund',
        amount,
        currency: payment.currency,
        payment_id: payment.id,
        notes: body.notes ?? {},
        status: 'pending',
        created_at: now(),
      };
      state.refunds.set(refund.id as string, refund);
      if (amount + refunded >= (payment.amount as number)) payment.status = 'refunded';
      if (state.refundMode === 'webhook') {
        // Razorpay processes refunds asynchronously; the webhook confirms.
        setTimeout(() => {
          refund.status = 'processed';
          void deliver('refund.processed', {
            refund: { entity: refund },
            payment: { entity: payment },
          });
        }, 50);
      }
      return send(res, 200, refund);
    }

    const refundList = path.match(/^\/v1\/payments\/([A-Za-z0-9_]+)\/refunds$/);
    if (refundList && method === 'GET') {
      const items = [...state.refunds.values()].filter((r) => r.payment_id === refundList[1]);
      return send(res, 200, { entity: 'collection', count: items.length, items });
    }

    const refundGet = path.match(/^\/v1\/refunds\/([A-Za-z0-9_]+)$/);
    if (refundGet && method === 'GET') {
      const refund = state.refunds.get(refundGet[1] ?? '');
      return refund
        ? send(res, 200, refund)
        : providerError(res, 400, 'The id provided does not exist');
    }

    return providerError(res, 404, 'The requested URL was not found on the server.');
  });

  const port = options.port ?? Number(process.env.RAZORPAY_MOCK_PORT ?? 54399);
  const host = options.host ?? process.env.RAZORPAY_MOCK_HOST ?? '0.0.0.0';
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve());
  });
  return {
    url: `http://127.0.0.1:${port}`,
    server,
    state,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

// CLI: node tools/razorpay-mock/server.ts
if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/').replace(/^\//, '')}`) {
  const mock = await startRazorpayMock({ log: true });
  console.log(
    `[razorpay-mock] DEV Razorpay stand-in on ${mock.url} (webhooks → ${mock.state.webhookUrl})`,
  );
}
