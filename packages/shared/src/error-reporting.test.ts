import { describe, expect, it } from 'vitest';
import { scrubErrorText, sentryEnvelope } from './error-reporting.ts';

describe('error reporting (decision 56)', () => {
  it('builds a Sentry envelope from a DSN', () => {
    const request = sentryEnvelope(
      'https://publickey123@o1.ingest.sentry.io/4507',
      {
        type: 'TypeError',
        message: 'x is undefined',
        service: 'admin-web',
        environment: 'staging',
        tags: { requestId: 'req-1', route: '/orders/[id]' },
      },
      new Date('2026-12-04T10:00:00Z'),
    );
    expect(request?.url).toBe('https://o1.ingest.sentry.io/api/4507/envelope/');
    expect(request?.headers['X-Sentry-Auth']).toContain('sentry_key=publickey123');
    const [header, item, event] = (request?.body ?? '').split('\n').map((l) => JSON.parse(l));
    expect(item).toEqual({ type: 'event' });
    expect(event.event_id).toBe(header.event_id);
    expect(event.exception.values[0]).toEqual({ type: 'TypeError', value: 'x is undefined' });
    expect(event.tags).toEqual({ service: 'admin-web', requestId: 'req-1', route: '/orders/[id]' });
  });

  it('refuses invalid DSNs', () => {
    expect(
      sentryEnvelope('not a url', {
        type: 'E',
        message: 'm',
        service: 'admin-web',
        environment: 'x',
      }),
    ).toBeNull();
    expect(
      sentryEnvelope('https://o1.ingest.sentry.io/4507', {
        type: 'E',
        message: 'm',
        service: 'admin-web',
        environment: 'x',
      }),
    ).toBeNull();
  });

  it('never sends phone numbers, emails or tokens', () => {
    expect(
      scrubErrorText(
        'customer +91 99999 00001 (a.b@example.com) token eyJhbGciOi.eyJzdWIiOi.c2lnbmF0dXJl failed',
      ),
    ).toBe('customer [number] ([email]) token [token] failed');
  });
});
