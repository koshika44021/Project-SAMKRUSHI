# Launch checklist (production release 1)

Master §10 Phase 9, ARCH §14 and §24, ADR-0017. **Production must stay blocked until every item in sections 1–3 is ticked** (ARCH §14). This list is a technical checklist, not legal advice: the founders confirm actual obligations with qualified professionals.

## 1. Legal and regulatory gates (founders and advisers)

- [ ] **FSSAI** registration or licence of the right category for SAMKRUSHI's activities (procurement, packing, storage, e-commerce retail) and premises; supplier/packing facility documents ([FoSCoS](https://foscos.fssai.gov.in/)). ARCH §14.1
- [ ] **Legal Metrology:** pack declarations, weighing scales verified/stamped, online product declarations. ARCH §14.2
- [ ] **GST** registration, rates and invoicing confirmed by the CA; tax settings changed only after that (`tax.configuration` stays "not configured" until then). ARCH §14.3
- [ ] Company, Telangana/GHMC trade, Shops and Establishments and labour requirements. ARCH §14.3
- [ ] **Consumer Protection (E-Commerce) Rules:** business details, grievance officer, prices/units/fees shown, complaint process. ARCH §14.4
- [ ] **DPDP Act:** consent notice, purpose, retention, deletion, grievance contact, breach process. ARCH §14.6
- [ ] **NIN's written permission for IFCT 2017** recorded before any nutrient value is stored on a hosted project (decision 69, ADR-0020 §8). Then enable the IFCT import for that project ([nutrition runbook](../runbooks/nutrition.md#production-gate)).
- [ ] **Nutrition claims reviewed:** the "High in" thresholds, reference values and wording in ADR-0020 §5 approved by the founders and their advisers (decision 96), so the DEV tag can come off.
- [ ] **Family data in the privacy review** (release m2, M2 spec §3, ADR-0019): customers record an optional name and an age group for each family member, children included, to get amount suggestions for packs and milk. Only the customer can see them (no staff role, and the audit history redacts them), and they are deleted with the account. Advisers confirm whether the DPDP rules for children's personal data apply when a parent records them, and the privacy policy, the consent notice and the Play data safety answers ([Play Store guide](play-store.md#data-safety-draft-for-counsel)) cover them.
- [ ] **Policy text approved** and published from Settings › Policies: privacy, terms, refund, cancellation, delivery. No public page may say "Content pending founder/legal approval". ARCH §14.5
- [ ] `/contact` business and grievance-officer details (currently pending; needs a small content change once supplied).
- [ ] Supplier/packing facility agreement (food safety, weighing, damage, liability). ARCH §14.3

## 2. Accounts and services (founders)

| Account                                                                  | Needed for                              | Runbook                                                                           |
| ------------------------------------------------------------------------ | --------------------------------------- | --------------------------------------------------------------------------------- |
| Supabase organisation, staging + production projects (plan with backups) | Database, Auth, Storage, Functions      | [deployment](../runbooks/deployment.md), [backups](../runbooks/backup-restore.md) |
| SMS provider for **sign-in OTPs** (Supabase Auth)                        | Customer sign-in                        | [deployment](../runbooks/deployment.md)                                           |
| SMS provider + **DLT** sender ID and templates                           | Order SMS (decision 51)                 | [notifications](../runbooks/notifications.md)                                     |
| Razorpay (KYC, live keys, webhook)                                       | Payments (decision 49)                  | [payments](../runbooks/payments.md)                                               |
| Domain + admin website host                                              | Admin, hosted payment page, legal pages | [deployment](../runbooks/deployment.md)                                           |
| GitHub environments `staging`/`production`                               | Deploy pipeline                         | [deployment](../runbooks/deployment.md)                                           |
| Expo (EAS) organisation                                                  | App builds, push tokens                 | [Play Store](play-store.md)                                                       |
| Firebase project (FCM)                                                   | Android push                            | [notifications](../runbooks/notifications.md)                                     |
| Google Play Console (organisation)                                       | Android release                         | [Play Store](play-store.md)                                                       |
| Apple Developer Program (organisation)                                   | iOS release (after Android)             | [iOS plan](ios-release-plan.md)                                                   |
| Sentry (optional)                                                        | Error reporting (decision 56)           | [incidents](../runbooks/incidents.md)                                             |
| Password manager owned by the founders                                   | Secrets list, signing key backups       | [deployment](../runbooks/deployment.md#secrets-list)                              |

## 3. Founder decisions to confirm before production

Every value below is a **prototype** value recorded in [business-decisions.md](../business-decisions.md). Confirm or change each one (most are settings, edited with a reason).

- [ ] **Store identity:** application ID, bundle ID, app name, scheme, final logo and colours (ADR-0009).
- [ ] **Store and support contacts** (`store.display_name`, `support.contacts`): DEV placeholders today.
- [ ] **Checkout and payments**, decisions 27–37: delivery fee, minimum order, tax display, 15-minute hold, cancellation and refund policy, COD (off). Checklist: [payments runbook](../runbooks/payments.md#before-production-founderops-sign-off).
- [ ] **Fulfilment**, decisions 38–41: delivery code, short-pack refunds, failed delivery and returns. Checklist: [fulfilment runbook](../runbooks/fulfilment.md#production-checklist).
- [ ] **Packs** (release m2), decisions 65–68, 83, 100–103: the three pack types and the default, the reminder time and text, the "Fill my pack" rule and the price rule (the sum of the items for now; pack-level pricing is open). Checklist: [packs runbook](../runbooks/packs.md#before-production).
- [ ] **Customer orders and support**, decisions 42–48: cancellation rules, support topics, photo limits, deletion and retention, COD cash process. Checklist: [support runbook](../runbooks/support.md#production-checklist).
- [ ] **Notifications**, decisions 50–52: events and channels, SMS provider and templates, permission timing.
- [ ] **Reports and expenses**, decisions 53–54: definitions confirmed **with the accountant**.
- [ ] **Monitoring**, decision 56: who watches System health and when; Sentry or not.
- [ ] **Backups**, decision 57: Supabase plan, PITR, storage-bucket copies.
- [ ] **Rate limits**, decision 58.
- [ ] **ADMIN_DASHBOARD §16 defaults** (roles and staff permissions as built).
- [ ] Substitution options (deferred; the app offers none in release 1).

## 4. Technical go-live (engineering, with ops)

- [ ] Staging set up end to end and smoke-tested ([deployment runbook](../runbooks/deployment.md#first-time-setup-of-a-hosted-environment)).
- [ ] Production set up the same way; no dev seed; no mock URLs or simulator flags in any secret.
- [ ] Vault secrets present; all cron jobs succeed (System health › "Scheduled jobs not running" = 0), including `samkrushi-pack-reminders` (release m2); `sweep-orphan-objects` scheduled.
- [ ] Razorpay live webhook delivers (`payment_events` receives the test event).
- [ ] **Hosted restore drill** done and recorded (launch gate, decision 57).
- [ ] First super_admin bootstrapped; staff accounts created with the right roles; staff passwords meet the policy.
- [ ] Real catalog (products, photos, prices), suppliers, zones/PIN codes and delivery slots entered; DEV/test data absent.
- [ ] **Pack suggestions** (release m2): Settings › Packs › "Items it may suggest" names the launch catalog's vegetable and fruit categories (only the dev seed sets the DEV groups; without both lists the app hides the meter and "Fill my pack"), and every piece and bunch size of those products has its weight in Products & availability › Nutrition ([packs runbook](../runbooks/packs.md)).
- [ ] Settings reviewed one by one (Checkout settings page + the SQL-only keys in the deployment runbook).
- [ ] Push and SMS tested on a production internal build; System health shows no failed notifications.
- [ ] Play internal testing passed ([Play Store guide](play-store.md#6-release-test-checklist-preview-and-internal-builds)).
- [ ] Manual contingency ready: printed pick list and delivery sheet, a phone line for customers if the app is down ([incidents runbook](../runbooks/incidents.md#database-restore-or-provider-outage)).

## 5. Launch day and the first weeks

- [ ] Staged rollout started (10 %); watch System health, Android vitals, support tickets and payment exceptions.
- [ ] Daily: close COD days, record expenses, check Reports › Daily sales against the day's cash and Razorpay dashboard.
- [ ] Weekly: review failed notifications and refunds needing attention; repeat the restore drill every quarter.
