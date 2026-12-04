/**
 * LOCAL push + SMS stand-in (ADR-0017). DEV / TEST ONLY — never deploy.
 *
 * The dispatch-outbox Edge Function talks to it through EXPO_PUSH_URL and
 * SMS_API_URL, so the real dispatcher code path is exercised.
 *
 *   POST /--/api/v2/push/send   Expo push API: array of messages → { data: tickets[] }
 *                               tokens containing "Unregistered" → DeviceNotRegistered,
 *                               "RateLimited" → MessageRateExceeded
 *   POST /sms/send              generic SMS gateway (Bearer SMS_API_KEY):
 *                               { to, templateId, text, variables } → { id }
 *
 * Dev controls:
 *   POST /_dev/fail-next  { target: push | sms, status, times? }   inject provider failures
 *   GET  /_dev/messages   recorded pushes and SMS     POST /_dev/reset
 *
 * Run: `pnpm dev:notify` (node tools/notify-mock/server.ts), port 54398.
 */
import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

export interface NotifyMockOptions {
  port?: number;
  host?: string;
  smsApiKey?: string;
  log?: boolean;
}

type Json = Record<string, unknown>;

export interface RecordedPush {
  to: string;
  title: string;
  body: string;
  data: Json;
  channelId?: string;
}
export interface RecordedSms {
  to: string;
  templateId: string;
  text: string;
}

interface State {
  pushes: RecordedPush[];
  sms: RecordedSms[];
  failures: { target: 'push' | 'sms'; status: number; remaining: number }[];
}

export interface NotifyMock {
  url: string;
  server: Server;
  state: State;
  close: () => Promise<void>;
}

const ticketId = () => `ticket-${randomBytes(6).toString('hex')}`;

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as unknown) : null;
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function takeFailure(state: State, target: 'push' | 'sms'): number | null {
  const failure = state.failures.find((f) => f.target === target && f.remaining > 0);
  if (!failure) return null;
  failure.remaining -= 1;
  return failure.status;
}

function pushTicket(state: State, message: Json): Json {
  const to = String(message.to ?? '');
  if (to.includes('Unregistered')) {
    return {
      status: 'error',
      message: `"${to}" is not a registered push notification recipient`,
      details: { error: 'DeviceNotRegistered' },
    };
  }
  if (to.includes('RateLimited')) {
    return {
      status: 'error',
      message: 'Too many messages',
      details: { error: 'MessageRateExceeded' },
    };
  }
  state.pushes.push({
    to,
    title: String(message.title ?? ''),
    body: String(message.body ?? ''),
    data: (message.data ?? {}) as Json,
    ...(typeof message.channelId === 'string' ? { channelId: message.channelId } : {}),
  });
  return { status: 'ok', id: ticketId() };
}

export async function startNotifyMock(options: NotifyMockOptions = {}): Promise<NotifyMock> {
  const smsApiKey = options.smsApiKey ?? process.env.SMS_API_KEY ?? 'dev-only-sms-key';
  const state: State = { pushes: [], sms: [], failures: [] };

  const server = createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (options.log) console.log(`[notify-mock] ${method} ${path}`);
    try {
      if (path === '/_dev/reset' && method === 'POST') {
        state.pushes.length = 0;
        state.sms.length = 0;
        state.failures.length = 0;
        return send(res, 200, { ok: true });
      }
      if (path === '/_dev/messages' && method === 'GET') {
        return send(res, 200, { pushes: state.pushes, sms: state.sms });
      }
      if (path === '/_dev/fail-next' && method === 'POST') {
        const body = (await readJson(req)) as {
          target?: string;
          status?: number;
          times?: number;
        } | null;
        if (body?.target !== 'push' && body?.target !== 'sms')
          return send(res, 400, { error: 'target' });
        state.failures.push({
          target: body.target,
          status: body.status ?? 500,
          remaining: body.times ?? 1,
        });
        return send(res, 200, { ok: true });
      }

      if (path === '/--/api/v2/push/send' && method === 'POST') {
        const failed = takeFailure(state, 'push');
        if (failed)
          return send(res, failed, {
            errors: [{ code: 'INTERNAL', message: 'DEV injected failure' }],
          });
        const body = await readJson(req);
        const messages = (Array.isArray(body) ? body : [body]) as Json[];
        return send(res, 200, { data: messages.map((m) => pushTicket(state, m)) });
      }

      if (path === '/sms/send' && method === 'POST') {
        if (req.headers.authorization !== `Bearer ${smsApiKey}`)
          return send(res, 401, { error: 'unauthorized' });
        const failed = takeFailure(state, 'sms');
        if (failed) return send(res, failed, { error: 'DEV injected failure' });
        const body = (await readJson(req)) as Json | null;
        const to = String(body?.to ?? '');
        if (
          !/^\+91\d{10}$/.test(to) ||
          typeof body?.templateId !== 'string' ||
          typeof body?.text !== 'string'
        ) {
          return send(res, 400, { error: 'invalid message' });
        }
        state.sms.push({ to, templateId: body.templateId, text: body.text });
        return send(res, 200, { id: `sms-${randomBytes(6).toString('hex')}` });
      }

      return send(res, 404, { error: 'not found' });
    } catch {
      return send(res, 400, { error: 'bad request' });
    }
  });

  const port = options.port ?? Number(process.env.NOTIFY_MOCK_PORT ?? 54398);
  const host = options.host ?? process.env.NOTIFY_MOCK_HOST ?? '0.0.0.0';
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

// CLI: node tools/notify-mock/server.ts
if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/').replace(/^\//, '')}`) {
  const mock = await startNotifyMock({ log: true });
  console.log(`[notify-mock] DEV push + SMS stand-in on ${mock.url}`);
}
