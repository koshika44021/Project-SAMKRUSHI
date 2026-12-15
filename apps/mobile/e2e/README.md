# Customer app end-to-end tests (Maestro)

These are tap-through tests of the Android development build against the **local** stack. Each flow starts from a clean install state: no cart, no session, no saved PIN.

| Flow                        | Covers                                                                                                                                                                 |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `01-serviceability`         | Splash; PIN check: invalid, not served, paused (server message), served → Home                                                                                         |
| `02-browse-cart`            | ADD and steppers, the pack bar, Categories → listing, server search, product detail, My packs kept after an app restart, estimate, guest checkout gate                 |
| `03-sign-in-address`        | Phone OTP from the cart (wrong code refused, cart kept), add an address (server serviceability), address book, delete (soft archive), log out                          |
| `04-out-of-stock`           | A product out of stock for the delivery date shows other dates from the server; switching date makes it orderable                                                      |
| `05-slot-and-guest-account` | Slot sheet (server windows) and the guest Account screen (credits, policy)                                                                                             |
| `06-checkout`               | Two packs, server quote in My packs, payment screen (a row per pack, COD off), hosted Razorpay page (DEV simulator), failed attempt + retry, order by pack, Orders tab |
| `07-delivery-code`          | After `pnpm dev:fulfil --out`: Orders tab offers the code, rider on the way, **Show delivery code**, the same code on a second view                                    |
| `08-support`                | A held (unpaid) order cancelled from the order screen (design 29), a support chat about it, the chat list, and account deletion refused while 06's order is active     |
| `09-family`                 | Release m2 (M2-3): the Family tab signed out, sign-in from it, Member 1's age group on the first visit, a member added without a name, changed and removed (confirmed) |
| `10-nutrition`              | Release m2 (M2-4): nutrient values on product detail for the size (by weight and by bunch), the size dropdown rescaling them, All nutrients, About these values, cards |
| `11-packs`                  | Release m2 (M2-5): pack selector, one size in two packs, the pack chooser on a listing, ticks in My packs, then signed in: the meter and "Fill my pack" (after `09`)   |

## Prerequisites (one time)

- **Maestro CLI 2.13.0.** Download `maestro.zip` from the [GitHub release](https://github.com/mobile-dev-inc/maestro/releases/tag/cli-2.13.0). Check its SHA-256 against the digest on the release page; for 2.13.0 it is `ccc53667…dda5ff`. Unzip it, for example to `C:\Users\<you>\tools\maestro`. It needs `JAVA_HOME` pointing to JDK 17.
- **The development build installed on an emulator.** Build it with the Android recipe in `PROGRESS.md`, then run `adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`.

## Run

```bash
pnpm db:start && pnpm dev:storefront && pnpm dev:ifct       # DEV catalog supply, then IFCT foods and DEV nutrient values
pnpm exec supabase functions serve --env-file supabase/functions/.env &
cd apps/mobile && pnpm exec expo start --dev-client --port 8081 &   # .env.local: EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:54321
adb reverse tcp:8081 tcp:8081
# Phase 6 checkout (06-checkout): Razorpay mock + hosted payment page
pnpm dev:payments &                                          # tools/razorpay-mock on :54399
(cd apps/admin-web && pnpm build && pnpm start) &            # /pay/[token] on :3000 (DEV simulator)
adb reverse tcp:3000 tcp:3000
export JAVA_HOME="C:\Program Files\Microsoft\jdk-17.0.21.102-hotspot" MAESTRO_CLI_NO_ANALYTICS=1
pnpm --filter @samkrushi/mobile e2e:android
```

`e2e:android` runs flows 01–06 and 08–11, then `pnpm dev:fulfil --out` (packs the order 06 placed and sends the DEV rider out through the real RPCs), then `07-delivery-code`. Maestro can't run shell commands, so 07 carries the `phase7` tag and the workspace config excludes it from the first pass.

## Notes

- **Phase 6 native modules:** `expo-web-browser` (Custom Tabs payment hand-off) and `expo-crypto` (idempotency keys) need a development build made after 2026-12-02; rebuild and reinstall the APK.
- **Phase 8 native modules:** `expo-image-picker` and `expo-image-manipulator` (support photos) need a development build made after 2026-12-04. The picker uses the system photo picker, so no new permissions are requested (`CAMERA` is removed from the manifest).
- **Phase 9 native module:** `expo-notifications` (order updates, `POST_NOTIFICATIONS`) needs a development build made after 2026-12-04 (evening). Without it the app fails at start with a missing native module.
- **Local network permission (Android 17 emulators):** the dev client's "find, connect to … nearby devices" prompt is the local-network permission. If it is denied by hand, the app can no longer reach `10.0.2.2` (the splash never finishes). Maestro pre-grants it; after a manual denial run `adb shell pm clear-permission-flags com.example.samkrushi.dev android.permission.ACCESS_LOCAL_NETWORK user-set user-fixed` and `adb shell pm grant com.example.samkrushi.dev android.permission.ACCESS_LOCAL_NETWORK`.

- **Test data:** flows use the DEV zone PIN `999001` (and `999555` / `999009`), the "(DEV)" storefront products, and the local test number `+91 99999 00002` with code `123456`.
  - The integration tests use `00001`, so the two suites don't share addresses.
  - `04-out-of-stock` relies on `pnpm dev:storefront` leaving Mango without supply for tomorrow. "Tomorrow" is counted from the day of that run, so after midnight Mango has supply again: run `pnpm db:reset`, `pnpm dev:storefront` and `pnpm dev:ifct` on the new day before the suite.
  - **Don't run the suite between 23:00 and 00:00 IST.** The DEV slots close at 23:00 the day before (`supabase/seed/002_dev_customer.sql`), so Home offers the day after tomorrow and `01` fails on "Tomorrow".
  - `10-nutrition` needs `pnpm dev:ifct` (IFCT foods and the DEV products' approved values) and opens products by deep link (`samkrushi-dev://product/<id>`).
  - `11-packs` needs the pack suggestion groups from `pnpm dev:storefront` and Member 1's age group, which `09-family` sets on a fresh database; run 09 before it. It places no order, so `dev:fulfil` still finds 06's order for 07.
  - `09-family` removes the member it adds, so it can run again. Member 1 keeps its age group after the first run, so later runs skip the first-visit step. To see it again, clear the age group of `+919999900002`'s Member 1 in the local database (`update household_members set age_group = null, display_name = null where is_account_holder and user_id = (select id from profiles where phone_e164 = '+919999900002');`).
- **Text matching:** Maestro on Windows mis-reads non-ASCII text in flows, so `₹`, `·` and `–` are matched with `.`.
- **Taps the dev client takes:** the development build's floating menu button sits at the top right, over the right end of a listing's "Change" (so `11` taps its left side), and the pack bar covers the bottom of the screen once the cart has items (so `06` and `11` centre the card before adding).
- **Slow machine:** with the emulator, Docker and Metro running, the host CPU can sit near 100 % and Maestro steps take up to 15 s. The Home scrolls to Tomato in `02`, `03`, `06` and `08` therefore allow 60 s, and `03` waits 60 s for the cart after sign-in.
- **Permissions:** Maestro pre-grants permissions, so the development launcher's "nearby devices" (server discovery) prompt never blocks a flow. The app asks for notification permission at first launch (Phase 9); the pre-grant means that prompt never appears in a flow either.
