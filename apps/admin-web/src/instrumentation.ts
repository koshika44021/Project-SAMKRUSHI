import { sentryEnvelope } from '@samkrushi/shared';

/**
 * Optional error reporting (decision 56): unhandled server errors go to
 * Sentry when SENTRY_DSN is set. Only the error type, a scrubbed message,
 * the route and the request id are sent. Without the DSN nothing happens.
 */
export function register() {}

export async function onRequestError(
  error: unknown,
  request: { path: string; method: string; headers: Record<string, string | string[] | undefined> },
  context: { routePath?: string; routeType?: string },
) {
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn) return;
  const requestId = request.headers['x-request-id'];
  const envelope = sentryEnvelope(dsn, {
    type: error instanceof Error ? error.name : 'Error',
    message: error instanceof Error ? error.message : 'Unknown error',
    service: 'admin-web',
    environment: process.env.SENTRY_ENVIRONMENT?.trim() || process.env.NODE_ENV || 'production',
    tags: {
      route: context.routePath,
      routeType: context.routeType,
      method: request.method,
      requestId: typeof requestId === 'string' ? requestId : undefined,
    },
  });
  if (!envelope) return;
  await fetch(envelope.url, {
    method: 'POST',
    headers: envelope.headers,
    body: envelope.body,
  }).catch(() => undefined);
}
