import { serviceabilityDataSchema } from '@samkrushi/shared';
import { ApiClientError, apiGet, apiPost } from './api';

process.env.EXPO_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test_key_for_unit_tests';

const respond = (status: number, body: unknown) =>
  jest.fn().mockResolvedValue({
    ok: status < 400,
    status,
    json: async () => body,
  }) as unknown as typeof fetch;

const serviceable = {
  pin: '999001',
  result: 'serviceable',
  zone: { id: '5eed0000-0000-4000-8000-0000000000e1', code: 'DEV-ZONE', name: 'DEV Zone' },
  message: null,
  nextDeliveryDates: ['2026-11-28'],
};

describe('api client', () => {
  it('parses the success envelope and sends query + apikey', async () => {
    const fetchImpl = respond(200, { data: serviceable, meta: { requestId: 'r1' } });
    const data = await apiGet(
      'get-serviceability',
      serviceabilityDataSchema,
      { pin: '999001' },
      { fetchImpl },
    );
    expect(data.zone?.code).toBe('DEV-ZONE');
    const [url, init] = (fetchImpl as unknown as jest.Mock).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:54321/functions/v1/get-serviceability?pin=999001');
    expect((init.headers as Record<string, string>).apikey).toBe(
      'sb_publishable_test_key_for_unit_tests',
    );
  });

  it('maps the error envelope with field errors', async () => {
    const fetchImpl = respond(400, {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Please correct the highlighted fields.',
        details: [{ field: 'address.pinCode', message: 'Enter a valid 6-digit PIN code' }],
        requestId: 'r2',
      },
    });
    const error = await apiPost(
      'save-address',
      serviceabilityDataSchema,
      {},
      { fetchImpl, token: 't' },
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiClientError);
    expect((error as ApiClientError).code).toBe('VALIDATION_ERROR');
    expect((error as ApiClientError).fieldErrors[0]?.field).toBe('address.pinCode');
    const [, init] = (fetchImpl as unknown as jest.Mock).mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer t');
  });

  it('rejects a response that does not match the contract', async () => {
    const fetchImpl = respond(200, { data: { pin: 1 }, meta: { requestId: 'r3' } });
    await expect(
      apiGet('get-serviceability', serviceabilityDataSchema, {}, { fetchImpl }),
    ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('reports network failures as NETWORK_ERROR', async () => {
    const fetchImpl = jest
      .fn()
      .mockRejectedValue(new TypeError('Network request failed')) as unknown as typeof fetch;
    await expect(
      apiGet('get-app-config', serviceabilityDataSchema, {}, { fetchImpl }),
    ).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });
});
