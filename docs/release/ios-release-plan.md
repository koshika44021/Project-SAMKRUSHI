# iOS release plan and timeline

ADR-0009 (iOS follows Android release 1), ADR-0017 §7 (decision 59), IOS spec §11–§12. The app is one Expo codebase: every screen, rule and API call already shared with Android. What remains for iOS is accounts, iOS builds and device testing, push through APNs, Universal Links and the App Store forms.

**Status (2026-12-04):** no Apple Developer account; iOS has never been built (development is on Windows, so iOS builds run on EAS). CI checks the shared JS on every change.

## Timeline

Dates depend on accounts the founders still have to open, so the plan counts weeks relative to **T = the Android production launch**. Estimates are engineering estimates, not commitments.

| When                             | Work                                                                                                                                                                                           | Who               | Exit criterion                                                    |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ----------------------------------------------------------------- |
| T − 6 weeks                      | Enrol in the **Apple Developer Program as an organisation** (needs the D-U-N-S number; Apple's verification can take 1–2 weeks). Decide the **bundle ID** (permanent, like the Android ID).    | Founders          | Account active; bundle ID chosen                                  |
| T − 5 weeks                      | First EAS **iOS simulator build** (`pnpm --filter @samkrushi/mobile build:ios:dev`) against staging. Fix iOS-only layout issues (safe areas, keyboard, sheets, fonts).                         | Engineering       | Every screen renders on an iPhone SE and a large iPhone simulator |
| T − 4 weeks                      | **Signing and APNs:** let EAS create the distribution certificate and provisioning profile; upload an **APNs key** (Apple › Keys) to EAS. First **preview** build on TestFlight (internal).    | Founders + eng.   | TestFlight build installs on real iPhones                         |
| T − 3 weeks                      | Device testing on physical iPhones (oldest supported iOS and the current one): sign-in, Razorpay hosted checkout in SFSafariViewController (cancel, dismiss, app killed), push, delivery code. | Engineering + ops | Release checklist (below) passes on staging                       |
| T (Android launch) → T + 2 weeks | **Android stabilisation first.** Fixes found on Android ship to iOS from the same code. Meanwhile: Universal Links (needs the domain), App Privacy answers, screenshots, review notes.         | Everyone          | Android stable; App Store forms drafted                           |
| T + 2 weeks                      | **Production** iOS build against production; TestFlight internal round with real orders (small amounts, refunded).                                                                             | Engineering + ops | No open release blockers                                          |
| T + 3 weeks                      | **Submit for App Review** (usually 1–3 days; allow a week for a rejection round).                                                                                                              | Founders          | Approved                                                          |
| T + 4 weeks                      | **Phased release** (App Store spreads automatic updates over 7 days); watch System health, crashes and support.                                                                                | Everyone          | 100 % released                                                    |

If Android launch slips, the iOS rows from "T − 6" to "T − 3" can still run in parallel; the submission stays after the Android launch (ADR-0009).

## Decisions and open points for the founders

- **Bundle ID** and Apple account ownership (organisation account, two admins).
- **Notification permission timing on iOS.** Decision 52 asks at first launch. iOS shows the prompt only once, and Apple's guidance (and IOS spec §6.3) prefers asking in context, for example after the first order is placed. Allowed either way, but a contextual prompt usually gets more "Allow"s. Recommendation: keep first launch on Android, ask after the first order on iOS. **Decide before the first TestFlight build.**
- **Domain** for Universal Links (same domain as the admin website and the hosted payment page).
- **App Privacy** answers: same facts as the Play data safety draft ([play-store.md](play-store.md#data-safety-draft-for-counsel)), confirmed by counsel.

## Engineering checklist (iOS-specific)

- [ ] EAS env for iOS: `IOS_BUNDLE_IDENTIFIER`, `EAS_PROJECT_ID`, Supabase URL/key, `EXPO_PUBLIC_WEB_BASE_URL`.
- [ ] APNs key uploaded to EAS; `expo-notifications` uses the production APNs environment for preview and production builds (set in `app.config.ts`); push received on a TestFlight build; tap opens the order.
- [ ] Universal Links: `apple-app-site-association` served by the website for the approved domain; `ios.associatedDomains` in `app.config.ts`; the custom-scheme return link stays as the fallback for hosted checkout.
- [ ] Hosted checkout in SFSafariViewController: success, cancel, swipe-dismiss, app suspended and terminated (IOS spec §6.6).
- [ ] Session stays signed in across restarts (Keychain-backed secure storage, master §13.5).
- [ ] VoiceOver on the main flow; Dynamic Type at the largest size.
- [ ] Payments: physical goods through Razorpay; **no** In-App Purchase (App Store guideline 3.1.3(e), IOS spec §6.8). Check the current guidelines before submitting.
- [ ] Sign in with Apple is **not** required: the app uses phone OTP only, no third-party social login (guideline 4.8). Re-check if Google/Facebook sign-in is ever added.

## App Store submission checklist (IOS spec §12)

- [ ] App name, subtitle, description, keywords; no unsubstantiated claims (ARCH §14.4).
- [ ] Icons, screenshots (6.9" and 6.5" iPhone; iPad not supported: `supportsTablet: false`).
- [ ] Privacy policy URL (`/privacy-policy`, published), support URL (`/contact`).
- [ ] In-app account deletion: Account › Delete account (exists; guideline 5.1.1(v)).
- [ ] App Privacy nutrition label.
- [ ] Review notes: test phone number and code, a serviceable PIN, how to reach checkout; note that payment is for physical goods.
- [ ] Production Supabase, RLS, webhooks and jobs verified (deployment runbook) before live ordering.
