/**
 * Optional error reporting (decision 56): builds a Sentry envelope request
 * from a DSN. Runtime-neutral (admin-web on Node, Edge Functions on Deno);
 * callers send it with fetch. Only the error type, a scrubbed message and a
 * few tags are sent: no request bodies, tokens, phone numbers or emails.
 */
export interface ErrorReport {
  type: string;
  message: string;
  service: 'admin-web' | 'edge-functions';
  environment: string;
  tags?: Record<string, string | undefined>;
}

export interface EnvelopeRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
}

/** Removes phone numbers, emails and long tokens from free text. */
export function scrubErrorText(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/\+?\d[\d\s-]{8,}\d/g, '[number]')
    .replace(/\b(eyJ[\w-]+\.[\w-]+\.[\w-]+|[A-Za-z0-9_-]{32,})\b/g, '[token]')
    .slice(0, 300);
}

function eventId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** `https://<key>@<host>/<project>` → envelope request; null for an invalid DSN. */
export function sentryEnvelope(
  dsn: string,
  report: ErrorReport,
  now = new Date(),
): EnvelopeRequest | null {
  let parsed: URL;
  try {
    parsed = new URL(dsn);
  } catch {
    return null;
  }
  const key = parsed.username;
  const project = parsed.pathname.split('/').filter(Boolean).pop();
  if (!key || !project || !/^\d+$/.test(project) || !/^https?:$/.test(parsed.protocol)) return null;

  const id = eventId();
  const entries: [string, string | undefined][] = [
    ['service', report.service],
    ...Object.entries(report.tags ?? {}),
  ];
  const tags = Object.fromEntries(
    entries
      .filter((e): e is [string, string] => typeof e[1] === 'string' && e[1] !== '')
      .map(([k, v]) => [k.slice(0, 32), scrubErrorText(v).slice(0, 200)]),
  );
  const event = {
    event_id: id,
    timestamp: now.getTime() / 1000,
    platform: 'javascript',
    level: 'error',
    environment: report.environment.slice(0, 64),
    tags,
    exception: {
      values: [
        { type: report.type.slice(0, 100) || 'Error', value: scrubErrorText(report.message) },
      ],
    },
  };
  return {
    url: `${parsed.protocol}//${parsed.host}/api/${project}/envelope/`,
    headers: {
      'Content-Type': 'application/x-sentry-envelope',
      'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${key}, sentry_client=samkrushi/1.0`,
    },
    body: [
      JSON.stringify({ event_id: id, sent_at: now.toISOString() }),
      JSON.stringify({ type: 'event' }),
      JSON.stringify(event),
    ].join('\n'),
  };
}
