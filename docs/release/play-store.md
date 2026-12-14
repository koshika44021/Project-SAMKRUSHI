# Google Play release guide (Android release 1)

ADR-0009 (release configuration), ADR-0017 §7 (decision 59), ANDROID §6.6. Everything here is **prepared, not done**: there is no Play Console account, no approved application ID and no approved store listing yet. Store wording, the privacy policy and the data safety answers must be confirmed by the founders and their advisers before submission.

## 1. Accounts and identity (founders)

- [ ] **Google Play Console** developer account in the company's name (organisation account; D-U-N-S number needed). Two founders as admins; nobody's personal account.
- [ ] **Application ID**, for example `in.samkrushi.app`. **It can never change after the first upload.** Set it as the EAS variable `ANDROID_APPLICATION_ID` (production; preview adds `.preview`). Until then production builds refuse to start (by design).
- [ ] App name, short description, full description (no unsubstantiated claims such as "organic" or "pesticide-free", ARCH §14.4).
- [ ] Final icon, adaptive icon, splash and feature graphic (the current assets are placeholders).
- [ ] **Expo account** (organisation) and `eas init` → `EAS_PROJECT_ID`, `EAS_OWNER`.
- [ ] **Firebase project** for FCM push → `google-services.json` and the FCM V1 key in EAS ([notifications runbook](../runbooks/notifications.md#before-production)).

## 2. Signing

- Use **Play App Signing** (Google keeps the app signing key). EAS generates and stores the **upload key** (`eas credentials`). Download a backup of the upload key and keep it in the founders' password manager.
- Never commit keystores or service-account JSON files.
- For `eas submit`, create a Google Cloud service account with the Play Console "Release manager" permission and upload its JSON key to EAS (Credentials › Android › Google Service Account).

## 3. Build and test

1. Hosted **staging** environment working end to end ([deployment runbook](../runbooks/deployment.md)).
2. **Preview build** (internal APK) against staging: Actions › Mobile release › `preview`. Install on real phones (at least one Android 10–12 and one Android 13+, a small and a large screen, one low-memory device) and run the checklist in §6.
3. **Production build** (AAB) against production: Actions › Mobile release › `production`, `submit` ticked → Play **internal testing** track as a draft (`eas.json` › submit).
4. Internal testers (founders, ops) test it from Play for at least a few days of real orders.
5. Optionally a **closed testing** track with friendly customers.

Version numbers: `version` in `app.config.ts` is the marketing version (`0.1.0`); EAS increments the build number (`versionCode`) on every production build (`appVersionSource: remote`).

## 4. Store listing and policy forms

- [ ] **Privacy policy URL:** `https://<admin domain>/privacy-policy` (published from Settings › Policies; must not say "pending").
- [ ] **Account deletion URL:** `https://<admin domain>/delete-account` (Play requires a web link as well as the in-app path, which exists: Account › Delete account).
- [ ] **Data safety form**: draft answers below; confirm with counsel.
- [ ] **Content rating** questionnaire (shopping app, no user-generated public content).
- [ ] **Target audience:** adults (18+); not designed for children.
- [ ] **App access:** reviewers need to sign in. Provide a test phone number and code on the production Auth configuration (Supabase Auth › Phone › test numbers) and a serviceable PIN, or instructions.
- [ ] **Ads:** the app contains no ads.
- [ ] **Financial features:** none (payments are for physical goods through Razorpay).
- [ ] Screenshots (phone, at least 2; use real catalog photos, not DEV placeholders) and the feature graphic.
- [ ] Contact email and website for the listing.

### Data safety (draft for counsel)

What the app and its backend collect, and why. "Shared" in Google's sense excludes service providers that process data on SAMKRUSHI's behalf (Supabase, Razorpay, Expo/Firebase push, the SMS provider): confirm this reading with counsel.

| Data type (Play category)                   | Collected | Purpose                                       | Optional?         | Notes                                                                                                           |
| ------------------------------------------- | --------- | --------------------------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------- |
| Phone number (Personal info)                | Yes       | Account, sign-in, order SMS, delivery contact | Required to order | Sign-in by OTP                                                                                                  |
| Name (Personal info)                        | Yes       | Account, delivery                             | Required to order |                                                                                                                 |
| Address (Personal info)                     | Yes       | Delivery                                      | Required to order | Typed by the customer; no GPS location is collected                                                             |
| Email address (Personal info)               | Yes       | Account (contact)                             | Optional          | Optional field on the profile; sign-in is by phone                                                              |
| Purchase history (Financial info)           | Yes       | Orders, refunds, support                      | Required to order |                                                                                                                 |
| Payment card / UPI details                  | **No**    |                                               |                   | Entered on Razorpay's page; the app and backend never see them                                                  |
| Family members (Personal info › Other info) | Yes       | Amount suggestions for packs and milk         | Optional          | Release m2: an optional name and an age group per member; only the customer sees them; deleted with the account |
| In-app messages (Messages › Other)          | Yes       | Customer support                              | Optional          | Support chats                                                                                                   |
| Photos (Photos and videos)                  | Yes       | Customer support                              | Optional          | Only photos the customer attaches; system photo picker, no storage permission                                   |
| Device or other IDs                         | Yes       | Order notifications                           | Optional          | Expo push token, only if notifications are allowed                                                              |
| Location, contacts, calendar, audio, files  | No        |                                               |                   | Blocked in the manifest                                                                                         |
| App activity, analytics, crash logs         | No        |                                               |                   | No analytics SDK in the app                                                                                     |

- **Encrypted in transit:** yes (HTTPS only in production).
- **Deletion:** customers can request deletion in the app and at `/delete-account`; personal details are removed, while orders, payments and refunds are kept without personal details for legal and accounting reasons (decision 46). The privacy policy must say so.

Permissions in the production manifest: `INTERNET`, `VIBRATE`, `POST_NOTIFICATIONS`, plus the ones the build tools add (for example `RECEIVE_BOOT_COMPLETED` for notifications). Check the merged manifest of the production AAB before submitting (`bundletool dump manifest`).

## 5. Rollout

1. Promote the tested build from internal testing to **production** with a **staged rollout**: 10 % → 25 % → 50 % → 100 %, at least a day each.
2. Watch System health, Sentry (if on), Play Console › Android vitals (crashes, ANRs) and support tickets at each step.
3. **Halt** the rollout in Play Console if crashes or order problems appear; fix, build a new version, restart the rollout. Halting doesn't remove the app from phones that already updated; if an old version must stop working, raise `app.min_supported_version` ([deployment runbook](../runbooks/deployment.md)).

## 6. Release test checklist (preview and internal builds)

- [ ] First launch: notification prompt; allow and deny both work; PIN check; Home.
- [ ] Browse, search, cart survives an app restart.
- [ ] Sign in with OTP; add an address; checkout with the Razorpay **test** card on staging (on the production internal build: a small real order, then refund it).
- [ ] Payment cancelled / Custom Tab dismissed / app killed during payment → the order recovers to the right state.
- [ ] Order notifications arrive (confirmed, out for delivery, delivered) and a tap opens the order.
- [ ] Delivery code shown; the rider confirms delivery with it.
- [ ] Cancel an order; support chat with a photo; policy screens open the published pages.
- [ ] Account deletion request (on a throwaway test account).
- [ ] Offline banner; slow network; the largest font size; TalkBack on the main flow.
