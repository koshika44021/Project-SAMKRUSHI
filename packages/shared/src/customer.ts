import { z } from 'zod';
import { reasonSchema } from './farmer.ts';
import { appPackTypeSchema, nutritionTargetSchema } from './packs.ts';
import { indianMobileSchema, normalizeIndianMobile } from './phone.ts';
import { businessDateSchema } from './time.ts';

/**
 * Customer browse contracts (Phase 5, ADR-0013): app config, serviceability,
 * delivery slots, sign-in input, profile and addresses. Runtime-neutral (Deno,
 * Node, React Native). The server re-validates everything.
 */

// ----------------------------------------------------------------- app config
export const appConfigDataSchema = z.object({
  settings: z.record(z.string(), z.unknown()),
  policies: z.array(
    z.object({
      type: z.string(),
      version: z.int(),
      title: z.string(),
      effectiveFrom: z.string().nullable(),
    }),
  ),
  /** The pack types customers can choose, in display order (ADR-0021 §2). */
  packTypes: z.array(appPackTypeSchema),
  /** Daily amounts per age group for pack and milk suggestions (ADR-0021 §7). */
  nutritionTargets: z.array(nutritionTargetSchema),
  serverBusinessDate: businessDateSchema,
  serverTime: z.string(),
});
export type AppConfigData = z.infer<typeof appConfigDataSchema>;

/**
 * Home content blocks (designs 2026-12-01): staff-managed, customer-visible
 * setting `home.banners`. Nothing is shown when the setting is absent — the
 * app never invents promotional copy. Images are public `product-images` keys.
 */
export const homeBannerSchema = z.object({
  id: z.string().min(1).max(40),
  style: z.enum(['hero', 'story']),
  eyebrow: z.string().max(40).optional(),
  title: z.string().min(1).max(80),
  ctaLabel: z.string().max(24).optional(),
  imageKey: z
    .string()
    .regex(/^[a-z0-9][a-z0-9/_.-]+$/)
    .max(300),
  categoryCode: z
    .string()
    .regex(/^[a-z0-9][a-z0-9_-]{1,49}$/)
    .optional(),
});
export type HomeBanner = z.infer<typeof homeBannerSchema>;

/**
 * Store & contacts (ADR-0018 §8): the store name and support contacts customers see. Staff
 * edit them in admin Settings; the database re-checks the same rules (valid_store_setting).
 */
export const storeDisplayNameSchema = z
  .string()
  .trim()
  .min(2, 'Use at least 2 characters')
  .max(60, 'Use up to 60 characters');

export const supportContactsSchema = z.object({
  // An Indian mobile in any common form, or another number in E.164 (for example a landline).
  phone: z
    .string()
    .trim()
    .transform((value, ctx) => {
      const mobile = normalizeIndianMobile(value);
      const compact = value.replace(/[\s\-().]/g, '');
      const e164 = mobile ?? (/^\+[1-9]\d{7,14}$/.test(compact) ? compact : null);
      if (!e164) {
        ctx.addIssue({
          code: 'custom',
          message: 'Enter a 10-digit mobile number or a number starting with +',
        });
        return z.NEVER;
      }
      return e164;
    }),
  email: z
    .string()
    .trim()
    .max(254, 'Use up to 254 characters')
    .pipe(z.email('Enter an email address')),
  hours: z.string().trim().min(3, 'Say when support answers').max(120, 'Use up to 120 characters'),
});
export type SupportContacts = z.output<typeof supportContactsSchema>;

export interface CustomerAppConfig {
  storeDisplayName: string | null;
  homeBanners: HomeBanner[];
  support: { phone: string | null; email: string | null; hours: string | null };
  codEnabled: boolean;
  checkoutMode: string | null;
  minSupportedVersion: { android: string | null; ios: string | null };
}

const asString = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** Typed view of the customer-visible settings. Missing keys stay null (never guessed). */
export function readAppConfig(settings: Record<string, unknown>): CustomerAppConfig {
  const support = asRecord(settings['support.contacts']);
  const minVersion = asRecord(settings['app.min_supported_version']);
  const banners = z.array(homeBannerSchema).max(10).safeParse(settings['home.banners']);
  return {
    storeDisplayName: asString(settings['store.display_name']),
    homeBanners: banners.success ? banners.data : [],
    support: {
      phone: asString(support.phone),
      email: asString(support.email),
      hours: asString(support.hours),
    },
    codEnabled: settings['feature.cod_enabled'] === true,
    checkoutMode: asString(settings['payment.checkout_mode']),
    minSupportedVersion: {
      android: asString(minVersion.android),
      ios: asString(minVersion.ios),
    },
  };
}

/** Compares dotted numeric versions ("1.2.10" > "1.2.9"). Unknown minimums never block. */
export function isVersionSupported(current: string, minimum: string | null): boolean {
  if (!minimum) return true;
  const parse = (v: string) => v.split('.').map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(current);
  const b = parse(minimum);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const left = a[i] ?? 0;
    const right = b[i] ?? 0;
    if (left !== right) return left > right;
  }
  return true;
}

// ------------------------------------------------------------- serviceability
export const PIN_CODE = /^[1-9]\d{5}$/;
export const pinCodeSchema = z.string().trim().regex(PIN_CODE, 'Enter a valid 6-digit PIN code');

export const SERVICEABILITY_RESULTS = [
  'serviceable',
  'suspended',
  'not_serviceable',
  'invalid_pin',
] as const;
export const serviceabilityResultSchema = z.enum(SERVICEABILITY_RESULTS);
export type ServiceabilityResult = z.infer<typeof serviceabilityResultSchema>;

export const serviceabilityQuerySchema = z.object({ pin: z.string().max(12) });
export const serviceabilityDataSchema = z.object({
  pin: z.string(),
  result: serviceabilityResultSchema,
  zone: z.object({ id: z.uuid(), code: z.string(), name: z.string() }).nullable(),
  message: z.string().nullable(),
  nextDeliveryDates: z.array(businessDateSchema),
});
export type ServiceabilityData = z.infer<typeof serviceabilityDataSchema>;

// ----------------------------------------------------------------- slots
export const SLOT_STATES = ['available', 'full', 'closed'] as const;
export const slotStateSchema = z.enum(SLOT_STATES);
export const deliverySlotsQuerySchema = z.object({
  zoneId: z.uuid(),
  from: businessDateSchema.optional(),
  days: z.coerce.number().int().min(1).max(31).optional(),
});
export const deliverySlotsDataSchema = z.object({
  zoneId: z.uuid(),
  days: z.array(
    z.object({
      date: businessDateSchema,
      slots: z.array(
        z.object({
          id: z.uuid(),
          startsAt: z.string().regex(/^\d{2}:\d{2}$/),
          endsAt: z.string().regex(/^\d{2}:\d{2}$/),
          cutoffAt: z.string(),
          state: slotStateSchema,
        }),
      ),
    }),
  ),
});
export type DeliverySlotsData = z.infer<typeof deliverySlotsDataSchema>;

/**
 * Staff slot editor (ADR-0018 §8). Times are Asia/Kolkata wall-clock "HH:MM"; the cutoff is
 * an IST date and time. The database re-checks every rule (admin_save_delivery_slot).
 */
const wallClock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');
export const deliverySlotSaveSchema = z
  .object({
    slotId: z.uuid().nullable(),
    zoneId: z.uuid(),
    slotDate: businessDateSchema,
    startsAt: wallClock,
    endsAt: wallClock,
    cutoffDate: businessDateSchema,
    cutoffTime: wallClock,
    capacity: z.coerce
      .number('Enter a number')
      .int('Use a whole number')
      .min(0, 'Capacity can’t be negative')
      .max(100_000, 'Use at most 100,000'),
    status: z.enum(['open', 'closed']),
    expectedVersion: z.coerce.number().int().min(1).nullable(),
    reason: reasonSchema,
  })
  .refine((v) => v.endsAt > v.startsAt, {
    path: ['endsAt'],
    message: 'The window must end after it starts',
  })
  .refine((v) => `${v.cutoffDate}T${v.cutoffTime}` < `${v.slotDate}T${v.startsAt}`, {
    path: ['cutoffTime'],
    message: 'The order cutoff must be before the window starts',
  });
export type DeliverySlotSave = z.output<typeof deliverySlotSaveSchema>;

/** Staff zone editor and pausing (ADR-0018 §8). The database re-checks every rule. */
export const zoneRenameSchema = z.object({
  zoneId: z.uuid(),
  name: z.string().trim().min(2, 'Use at least 2 characters').max(120, 'Use up to 120 characters'),
  expectedVersion: z.coerce.number().int().min(1),
  reason: reasonSchema,
});

export const zonePinSchema = z.object({
  zoneId: z.uuid(),
  pinCode: z
    .string()
    .trim()
    .regex(/^[1-9]\d{5}$/, 'A PIN code has 6 digits and doesn’t start with 0'),
  reason: reasonSchema,
});

export const deliveriesPausedSchema = z
  .object({
    /** null pauses or resumes every zone. */
    zoneId: z.uuid().nullable(),
    paused: z.boolean(),
    message: z.string().trim().max(300, 'Use up to 300 characters'),
    reason: reasonSchema,
  })
  .refine((v) => !v.paused || v.message.length >= 3, {
    path: ['message'],
    message: 'Write the message customers see (at least 3 characters)',
  });

// ------------------------------------------------------------ sign-in (OTP)
export const phoneSignInSchema = z.object({ phone: indianMobileSchema });
export const otpVerifySchema = z.object({
  phone: indianMobileSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

// ----------------------------------------------------------------- profile
export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(1, 'Enter your name').max(120),
  email: z
    .string()
    .trim()
    .max(254)
    .transform((value) => (value === '' ? null : value.toLowerCase()))
    .pipe(z.email('Enter a valid email address').nullable())
    .nullable()
    .optional(),
});
export type ProfileUpdate = z.output<typeof profileUpdateSchema>;

export const profileSchema = z.object({
  fullName: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
});
export type Profile = z.infer<typeof profileSchema>;

// --------------------------------------------------------------- addresses
export const ADDRESS_LABELS = ['home', 'work', 'other'] as const;
export const addressLabelSchema = z.enum(ADDRESS_LABELS);
export type AddressLabel = z.infer<typeof addressLabelSchema>;
export const ADDRESS_LABEL_NAMES: Record<AddressLabel, string> = {
  home: 'Home',
  work: 'Work',
  other: 'Other',
};

const requiredText = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();

export const addressFieldsSchema = z.object({
  label: addressLabelSchema.default('home'),
  recipientName: requiredText('Recipient name', 2, 120),
  contactPhone: indianMobileSchema,
  line1: requiredText('Address line 1', 3, 200),
  line2: optionalText(200),
  landmark: optionalText(120),
  locality: requiredText('Locality / area', 2, 120),
  city: requiredText('City', 2, 80),
  state: requiredText('State', 2, 80),
  pinCode: pinCodeSchema,
  makeDefault: z.boolean().default(false),
});
export type AddressFieldsInput = z.input<typeof addressFieldsSchema>;

/** `save-address` body: create (no id), update (id + version) or set default. */
export const saveAddressRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), address: addressFieldsSchema }),
  z.object({
    action: z.literal('update'),
    addressId: z.uuid(),
    expectedVersion: z.int().min(1),
    address: addressFieldsSchema,
  }),
  z.object({ action: z.literal('set_default'), addressId: z.uuid() }),
]);
export type SaveAddressRequest = z.output<typeof saveAddressRequestSchema>;

export const saveAddressDataSchema = z.object({
  id: z.uuid(),
  version: z.int(),
  isDefault: z.boolean(),
  serviceability: z
    .object({
      result: serviceabilityResultSchema,
      zoneId: z.uuid().nullable(),
      message: z.string().nullable(),
    })
    .optional(),
});

export const archiveAddressRequestSchema = z.object({
  addressId: z.uuid(),
  expectedVersion: z.int().min(1),
});

/** Address row as read RLS-direct (snake_case columns mapped to camelCase). */
export const addressSchema = z.object({
  id: z.uuid(),
  label: addressLabelSchema,
  recipientName: z.string(),
  contactPhone: z.string(),
  line1: z.string(),
  line2: z.string().nullable(),
  landmark: z.string().nullable(),
  locality: z.string(),
  city: z.string(),
  state: z.string(),
  pinCode: z.string(),
  serviceability: serviceabilityResultSchema,
  zoneId: z.uuid().nullable(),
  isDefault: z.boolean(),
  version: z.int(),
});
export type Address = z.infer<typeof addressSchema>;

/** Columns to select for the address list (never `*`: column grants). */
export const ADDRESS_COLUMNS =
  'id, label, recipient_name, contact_phone, line1, line2, landmark, locality, city, state, pin_code, serviceability, zone_id, is_default, version';

export function addressFromRow(row: Record<string, unknown>): Address {
  return addressSchema.parse({
    id: row.id,
    label: row.label,
    recipientName: row.recipient_name,
    contactPhone: row.contact_phone,
    line1: row.line1,
    line2: row.line2 ?? null,
    landmark: row.landmark ?? null,
    locality: row.locality,
    city: row.city,
    state: row.state,
    pinCode: row.pin_code,
    serviceability: row.serviceability,
    zoneId: row.zone_id ?? null,
    isDefault: row.is_default,
    version: row.version,
  });
}
