# ADR-0013: Customer identity, serviceability, delivery slots and addresses (Phase 5)

- **Status:** Accepted
- **Date:** 2026-11-27
- **Deciders:** Founders (2026-11-27: phone OTP with test codes in dev; DEV placeholder zone; synthetic dev slots; soft-archived addresses), engineering (model)

## Context

Master §7 and §10 Phase 5 call for `get-app-config`, `get-serviceability`, `get-delivery-slots`, profile read/update, an address list, `save-address`/`archive-address`, a guest catalog and a local cart revalidated after login (§13.4). Five founder decisions were open. Four were answered on 2026-11-27. Store contacts stay open and use labelled DEV placeholders.

## Decision

### Customer authentication

- **Phone OTP** through Supabase Auth.
- In development, only numbers in `[auth.sms.test_otp]` are used, with fixed test codes. No SMS provider is configured and nothing is sent.
- The SMS provider and India DLT registration must be chosen before launch (Phase 9 gate).
- Resend cooldown and attempt limits use the Auth settings in development. Production values are open (§13.7).
- A new **phone** sign-up gets a `profiles` row and the `customer` role from a database trigger. Staff are created by the server with email, so they never get the customer role this way. Customer sign-up never grants staff access (ADR-0005).
- Email is not collected at sign-up. It is optional on the profile.

### Service zones and PIN codes

- `service_zones` holds `code`, `name` and `status` (`active`, `suspended`, `inactive`), plus a customer-facing `suspension_message`.
- `zone_pin_codes` maps a 6-digit PIN to exactly one zone, with an `is_active` flag.
- The development seed has one fictitious **"DEV Zone"** with flagged test PINs. Real Hyderabad zones are entered by staff before launch.

`get-serviceability(pin)` returns one of the following results:

| Result            | When                                      |
| ----------------- | ----------------------------------------- |
| `invalid_pin`     | The input is not 6 digits starting 1–9    |
| `not_serviceable` | No active PIN row in an active zone       |
| `suspended`       | The zone is suspended (shows its message) |
| `serviceable`     | Otherwise                                 |

A `serviceable` result also includes the zone and its next delivery dates with open slots.

### Delivery slots

- `delivery_slots` holds the zone, `slot_date` (Asia/Kolkata), `starts_at`/`ends_at` (local time), `cutoff_at` (timestamptz, validated with server time), `capacity` (orders) and `status` (`open` or `closed`).
- The development seed generates **synthetic** slots. Real days, windows, capacity and cutoff are set by staff before Phase 6.
- `get-delivery-slots` returns server-computed state per slot: `available`, `full` or `closed`. A slot past its cutoff is `closed`.
- Capacity counting (slot reservations) arrives with `create-order` in Phase 6. Until then `full` cannot occur.

### Addresses

`customer_addresses` holds these fields, owned by `user_id`:

- label (`home`, `work`, `other`), recipient name, contact phone;
- line 1, line 2, landmark, **locality**, city, state, PIN;
- the resolved `zone_id` and serviceability result from the last save;
- `is_default`, `archived_at`;
- nullable latitude/longitude, unused (no location consent feature).

Rules:

- `save-address` creates or updates an address, or sets it as the default. It normalizes input and reruns the server serviceability check on every save.
- An address may be saved even when it is not serviceable, but it is stored with that result, and checkout (Phase 6) refuses it.
- Each customer has at most one default address that is not archived.
- **Soft archive** (founder decision): `archive-address` sets `archived_at`. Any address can be edited or archived, because orders keep their own address snapshot (Phase 6).
- Customers read their own addresses that are not archived (RLS) and never write the table directly.

### Profile

- Customers read their own `profiles` row (RLS) and update only `full_name` and `email` through `customer_update_profile`.
- The phone number comes from Auth and is not editable there.
- **Transport note:** master §7 lists profile update as RLS-direct with column grants. We use a `SECURITY DEFINER` RPC instead, so client roles stay read-only on every table (ADR-0011) and the update is audited with the customer actor. Reads stay RLS-direct.

### Public category list

Master §7 makes the category list public. `anon` and `authenticated` read **active** `categories` rows directly. This is the only `anon` table grant; the security baseline test allows exactly this one.

### Local phone auth

Local Auth needs some SMS provider enabled before it allows phone login. `supabase/config.toml` therefore enables a Twilio placeholder with fake values (no account, nothing is sent). Only the `[auth.sms.test_otp]` numbers (`+91 99999 000xx`, code `123456`) can sign in locally.

### App config

`get-app-config` returns only `app_settings` rows with `is_customer_visible = true`, plus the current policy versions. In development this includes:

- store display name and support contacts, labelled "DEV — not real contact";
- feature flags such as COD enabled (false) and payment checkout mode (`hosted`);
- the minimum supported app version.

### Cart

The cart is **local only** (no server cart). Revalidation after login uses `get-catalog` and `get-product-detail` for the cart's products. Each line is flagged, never silently changed, when:

- the SKU is inactive;
- the price has changed;
- the SKU is unavailable;
- the quantity is above `maxOrderable`.

The shared, runtime-neutral function `revalidateCart` does the comparison, so it can be tested and reused by `get-checkout-quote` in Phase 6. The app never computes authoritative totals. Its subtotal is labelled "estimate, confirmed at checkout".

## Consequences

- Phase 6 checkout reads `customer_addresses.zone_id` and `delivery_slots`, and adds slot capacity reservations under a lock.
- Before launch: choose the SMS provider and complete DLT; enter real zones, PINs and slots; supply store and support contacts.

## References

- Master §5, §7, §10, §13.4, §13.5
- ANDROID §4.1–§4.10; IOS §5.1–§5.9
- ADR-0003, ADR-0005, ADR-0011
