import {
  type ApiErrorCode,
  fail,
  httpStatusForErrorCode,
  ok,
  requestIdSchema,
  sentryEnvelope,
} from '@samkrushi/shared';

/** Shared HTTP helpers for Edge Functions: envelope, request id, restricted CORS, JSON logs. */

export function requestIdFrom(req: Request): string {
  const parsed = requestIdSchema.safeParse(req.headers.get('x-request-id'));
  return parsed.success && /^[\w.:-]+$/.test(parsed.data) ? parsed.data : crypto.randomUUID();
}

function corsHeaders(req: Request): Record<string, string> {
  const allowed = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const origin = req.headers.get('origin');
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, x-request-id',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    Vary: 'Origin',
  };
}

const BASE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
};

export function jsonOk<T>(req: Request, requestId: string, data: T): Response {
  return new Response(JSON.stringify(ok(data, { requestId })), {
    status: 200,
    headers: {
      ...BASE_HEADERS,
      ...corsHeaders(req),
      'X-Request-Id': requestId,
      'Cache-Control': 'no-store',
    },
  });
}

export function jsonError(
  req: Request,
  requestId: string,
  code: ApiErrorCode,
  message: string,
  details?: { field: string; message: string }[],
  payload?: unknown,
): Response {
  return new Response(JSON.stringify(fail(code, message, requestId, details, payload)), {
    status: httpStatusForErrorCode(code),
    headers: {
      ...BASE_HEADERS,
      ...corsHeaders(req),
      'X-Request-Id': requestId,
      'Cache-Control': 'no-store',
    },
  });
}

export function preflight(req: Request): Response | null {
  if (req.method !== 'OPTIONS') return null;
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

/** Structured log line without PII or secrets. Errors also go to Sentry when SENTRY_DSN is set. */
export function log(
  level: 'info' | 'error',
  msg: string,
  fields: Record<string, unknown> = {},
): void {
  const line = JSON.stringify({ level, msg, ...fields, at: new Date().toISOString() });
  if (level === 'error') {
    console.error(line);
    reportError(msg, fields);
  } else console.log(line);
}

function reportError(msg: string, fields: Record<string, unknown>): void {
  const dsn = Deno.env.get('SENTRY_DSN')?.trim();
  if (!dsn) return;
  const tag = (v: unknown) => (typeof v === 'string' ? v : undefined);
  const envelope = sentryEnvelope(dsn, {
    type: msg,
    message: tag(fields.error) ?? msg,
    service: 'edge-functions',
    environment: Deno.env.get('SENTRY_ENVIRONMENT')?.trim() || 'production',
    tags: { requestId: tag(fields.requestId), job: tag(fields.job) },
  });
  if (!envelope) return;
  const sending = fetch(envelope.url, {
    method: 'POST',
    headers: envelope.headers,
    body: envelope.body,
  }).catch(() => undefined);
  // Let the request finish without waiting for Sentry.
  (
    globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }
  ).EdgeRuntime?.waitUntil?.(sending);
}
