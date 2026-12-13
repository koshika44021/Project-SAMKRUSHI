import { describe, expect, it } from 'vitest';
import {
  addressFieldsSchema,
  isVersionSupported,
  otpVerifySchema,
  phoneSignInSchema,
  profileUpdateSchema,
  deliveriesPausedSchema,
  deliverySlotSaveSchema,
  readAppConfig,
  saveAddressRequestSchema,
  storeDisplayNameSchema,
  supportContactsSchema,
  zonePinSchema,
} from './customer.ts';

describe('delivery slot editor (ADR-0018 §8)', () => {
  const slot = {
    slotId: null,
    zoneId: '00000000-0000-4000-8000-000000000001',
    slotDate: '2026-12-15',
    startsAt: '06:00',
    endsAt: '08:00',
    cutoffDate: '2026-12-14',
    cutoffTime: '22:00',
    capacity: '40',
    status: 'open',
    expectedVersion: null,
    reason: 'DEV new slot',
  };

  it('accepts a window with a cutoff before it starts', () => {
    expect(deliverySlotSaveSchema.parse(slot).capacity).toBe(40);
  });

  it('refuses a window that ends first, a late cutoff and negative capacity', () => {
    const issues = (input: object) =>
      deliverySlotSaveSchema.safeParse({ ...slot, ...input }).error?.issues.map((i) => i.path[0]);
    expect(issues({ endsAt: '05:00' })).toEqual(['endsAt']);
    expect(issues({ cutoffDate: '2026-12-15', cutoffTime: '06:30' })).toEqual(['cutoffTime']);
    expect(issues({ capacity: '-1' })).toEqual(['capacity']);
    expect(issues({ reason: '' })).toEqual(['reason']);
  });
});

describe('zones and pausing (ADR-0018 §8)', () => {
  const zoneId = '00000000-0000-4000-8000-000000000001';

  it('checks PIN codes', () => {
    expect(zonePinSchema.parse({ zoneId, pinCode: ' 500081 ', reason: 'DEV pin' }).pinCode).toBe(
      '500081',
    );
    expect(zonePinSchema.safeParse({ zoneId, pinCode: '050081', reason: 'DEV pin' }).success).toBe(
      false,
    );
    expect(zonePinSchema.safeParse({ zoneId, pinCode: '50008', reason: 'DEV pin' }).success).toBe(
      false,
    );
  });

  it('needs the customer message to pause, not to resume', () => {
    const base = { zoneId: null, reason: 'DEV weather' };
    expect(deliveriesPausedSchema.safeParse({ ...base, paused: true, message: '' }).success).toBe(
      false,
    );
    expect(
      deliveriesPausedSchema.safeParse({ ...base, paused: true, message: 'Closed for rain' })
        .success,
    ).toBe(true);
    expect(deliveriesPausedSchema.safeParse({ ...base, paused: false, message: '' }).success).toBe(
      true,
    );
  });
});

describe('store settings (ADR-0018 §8)', () => {
  it('trims the store name and bounds its length', () => {
    expect(storeDisplayNameSchema.parse('  SAMKRUSHI  ')).toBe('SAMKRUSHI');
    expect(storeDisplayNameSchema.safeParse('S').success).toBe(false);
    expect(storeDisplayNameSchema.safeParse('x'.repeat(61)).success).toBe(false);
  });

  it('normalises the support phone and checks the email and hours', () => {
    const parsed = supportContactsSchema.parse({
      phone: '99999 99992',
      email: ' help@example.invalid ',
      hours: ' 7 AM to 7 PM ',
    });
    expect(parsed).toEqual({
      phone: '+919999999992',
      email: 'help@example.invalid',
      hours: '7 AM to 7 PM',
    });
    expect(
      supportContactsSchema.parse({ phone: '+91 40 1234 5678', email: 'a@b.in', hours: '24x7' })
        .phone,
    ).toBe('+914012345678');
    expect(
      supportContactsSchema.safeParse({ phone: '12345', email: 'a@b.in', hours: '24x7' }).success,
    ).toBe(false);
    expect(
      supportContactsSchema.safeParse({ phone: '9999999992', email: 'nope', hours: '24x7' })
        .success,
    ).toBe(false);
    expect(
      supportContactsSchema.safeParse({ phone: '9999999992', email: 'a@b.in', hours: '' }).success,
    ).toBe(false);
  });
});

const address = {
  recipientName: 'DEV Recipient',
  contactPhone: '99999 00001',
  line1: 'DEV House 1',
  locality: 'DEV Locality',
  city: 'DEV City',
  state: 'DEV State',
  pinCode: '999001',
};

describe('readAppConfig', () => {
  it('reads known keys and leaves missing ones null (never guessed)', () => {
    const config = readAppConfig({
      'store.display_name': 'SAMKRUSHI (DEV)',
      'support.contacts': { phone: 'DEV - not real contact' },
      'feature.cod_enabled': true,
      'app.min_supported_version': { android: '1.2.0' },
    });
    expect(config.storeDisplayName).toBe('SAMKRUSHI (DEV)');
    expect(config.support).toEqual({ phone: 'DEV - not real contact', email: null, hours: null });
    expect(config.codEnabled).toBe(true);
    expect(config.minSupportedVersion).toEqual({ android: '1.2.0', ios: null });
    expect(readAppConfig({}).codEnabled).toBe(false);
    expect(readAppConfig({}).homeBanners).toEqual([]);
  });

  it('accepts valid home banners and ignores malformed ones', () => {
    const banner = { id: 'b1', style: 'hero', title: 'DEV banner', imageKey: 'dev/banner.jpg' };
    expect(readAppConfig({ 'home.banners': [banner] }).homeBanners).toHaveLength(1);
    expect(
      readAppConfig({ 'home.banners': [{ ...banner, imageKey: '../x' }] }).homeBanners,
    ).toEqual([]);
    expect(readAppConfig({ 'home.banners': 'nope' }).homeBanners).toEqual([]);
  });
});

describe('isVersionSupported', () => {
  it.each([
    ['1.2.10', '1.2.9', true],
    ['1.2.0', '1.10.0', false],
    ['2.0', '2.0.0', true],
    ['0.1.0', null, true],
  ])('%s vs minimum %s', (current, minimum, expected) => {
    expect(isVersionSupported(current, minimum)).toBe(expected);
  });
});

describe('sign-in', () => {
  it('normalises the phone and requires a 6-digit code', () => {
    expect(phoneSignInSchema.parse({ phone: '99999 00001' }).phone).toBe('+919999900001');
    expect(otpVerifySchema.safeParse({ phone: '9999900001', code: '12345' }).success).toBe(false);
    expect(phoneSignInSchema.safeParse({ phone: '12345' }).success).toBe(false);
  });
});

describe('addresses', () => {
  it('normalises fields and defaults the label', () => {
    const parsed = addressFieldsSchema.parse({ ...address, line2: '' });
    expect(parsed.contactPhone).toBe('+919999900001');
    expect(parsed.label).toBe('home');
    expect(parsed.line2).toBeNull();
    expect(parsed.makeDefault).toBe(false);
  });

  it.each(['99900', '099001', 'abcdef'])('rejects PIN %j', (pinCode) => {
    expect(addressFieldsSchema.safeParse({ ...address, pinCode }).success).toBe(false);
  });

  it('distinguishes create, update and set-default requests', () => {
    expect(saveAddressRequestSchema.safeParse({ action: 'create', address }).success).toBe(true);
    expect(saveAddressRequestSchema.safeParse({ action: 'update', address }).success).toBe(false);
    expect(
      saveAddressRequestSchema.safeParse({
        action: 'set_default',
        addressId: '00000000-0000-4000-8000-0000000000a1',
      }).success,
    ).toBe(true);
  });
});

describe('profile', () => {
  it('makes email optional and lower-cases it', () => {
    expect(profileUpdateSchema.parse({ fullName: ' DEV ', email: ' A@B.Invalid ' })).toEqual({
      fullName: 'DEV',
      email: 'a@b.invalid',
    });
    expect(profileUpdateSchema.parse({ fullName: 'DEV', email: '' }).email).toBeNull();
    expect(profileUpdateSchema.safeParse({ fullName: 'DEV', email: 'nope' }).success).toBe(false);
  });
});
