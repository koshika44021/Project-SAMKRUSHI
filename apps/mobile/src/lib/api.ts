import {
  apiErrorSchema,
  type ApiErrorCode,
  type FieldError,
  responseMetaSchema,
} from '@samkrushi/shared';
import { z } from 'zod';
import { publicEnv } from './env';

/**
 * Thin client for the named Edge Functions (master §7). Every response is
 * validated against the shared envelope + data schema; anything unexpected is
 * an error, never trusted. The app never computes authoritative totals.
 */
const successEnvelopeSchema = z.object({ data: z.unknown(), meta: responseMetaSchema });

export type ClientErrorCode = ApiErrorCode | 'NETWORK_ERROR' | 'INVALID_RESPONSE';

export class ApiClientError extends Error {
  constructor(
    readonly code: ClientErrorCode,
    message: string,
    readonly status: number,
    readonly fieldErrors: FieldError[] = [],
    readonly requestId: string | null = null,
    /** Operation-specific context, e.g. the new quote on QUOTE_CHANGED. Validate before use. */
    readonly payload: unknown = undefined,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export interface ApiOptions {
  /** Bearer token for customer-only functions. */
  token?: string | null;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

async function request<T extends z.ZodType>(
  method: 'GET' | 'POST',
  name: string,
  schema: T,
  init: { params?: Record<string, string | undefined>; body?: unknown },
  options: ApiOptions = {},
): Promise<z.output<T>> {
  const env = publicEnv();
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(init.params ?? {}))
    if (value !== undefined && value !== '') query.set(key, value);
  const url = `${env.supabaseUrl}/functions/v1/${name}${query.size ? `?${query.toString()}` : ''}`;

  let response: Response;
  try {
    response = await (options.fetchImpl ?? fetch)(url, {
      method,
      headers: {
        apikey: env.supabasePublishableKey,
        Accept: 'application/json',
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    if ((error as { name?: string }).name === 'AbortError') throw error;
    throw new ApiClientError(
      'NETWORK_ERROR',
      'No connection. Check your network and try again.',
      0,
    );
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new ApiClientError(
      'INVALID_RESPONSE',
      'Unexpected response from the server.',
      response.status,
    );
  }

  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(json);
    if (!parsed.success) {
      throw new ApiClientError(
        'INVALID_RESPONSE',
        'Unexpected response from the server.',
        response.status,
      );
    }
    const { code, message, details, requestId, payload } = parsed.data.error;
    throw new ApiClientError(code, message, response.status, details ?? [], requestId, payload);
  }

  // Envelope first, then the data contract.
  const envelope = successEnvelopeSchema.safeParse(json);
  const parsed = envelope.success ? schema.safeParse(envelope.data.data) : null;
  if (!parsed?.success) {
    throw new ApiClientError(
      'INVALID_RESPONSE',
      'Unexpected response from the server.',
      response.status,
    );
  }
  return parsed.data as z.output<T>;
}

export const apiGet = <T extends z.ZodType>(
  name: string,
  schema: T,
  params: Record<string, string | undefined> = {},
  options?: ApiOptions,
) => request('GET', name, schema, { params }, options);

export const apiPost = <T extends z.ZodType>(
  name: string,
  schema: T,
  body: unknown,
  options?: ApiOptions,
) => request('POST', name, schema, { body }, options);
