# ADR-0019: Family members (release m2, phase M2-3)

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Founders (decisions 64, 83, 92; the Family designs approved on 2026-12-12); engineering (design)

## Context

M2 spec §3 adds a Family tab to the customer app. A customer lists the people they shop for, each with an optional name and an age group, so that packs (M2-5) and milk bookings (M2-6) can suggest amounts. The approved designs are the four Family screens in `docs/ui/m2-app/` (first visit, members, add a member, signed out) and the 5-tab bottom bar.

The rules come from the decisions:

- Age groups are Child 1–12, Teen 13–18 and Adult above 18; there is no group for babies under 1 (decisions 83, 92).
- The account holder is Member 1, created automatically and without an age group until the customer picks one. Member 1 can't be removed.
- A member without a name shows as "Member N", where N is its position. There are up to 10 members, as the setting `family.max_members` (decision 64).
- Family needs sign-in. Only the owner can read or change it; staff can't see it. It is deleted with the account. Children's details are personal data under the DPDP Act.

## Decision

### 1. Data

- A new enum `public.age_group` (`child`, `teen`, `adult`) and a table `public.household_members`:
  - `id`, `user_id` (the owner), `is_account_holder`, `display_name` (optional, 1–40 characters), `age_group` (null only for the account holder), `version`, `created_at`, `updated_at`.
  - One account holder per customer (partial unique index). `user_id`, `is_account_holder` and `created_at` never change.
- **Member 1** is created by a trigger when a customer profile is created (phone sign-up creates the profile). The migration adds Member 1 for every existing customer who isn't anonymised.
- **"Member N" is not stored.** The app lists members with the account holder first, then by when they were added, and names an unnamed member by its position. After a removal the later members move up, as the spec's "N is its position" says.
- **Limit:** a new customer-visible setting `family.max_members` with the value 10 (decision 64). It counts Member 1. The app reads it from the app config to show "4 of 10".

### 2. Privacy

- **RLS:** a customer reads only their own rows. No staff role has a policy, so the admin and the staff APIs never return family data (`admin_get_customer` already leaves it out).
- **Grants:** `authenticated` may select the columns; nobody may insert, update or delete directly. Every write goes through the RPCs below.
- **Audit:** the table has the audit trigger, so additions, changes and removals are recorded with the actor and request id, but the snapshots redact `display_name` and `age_group`. Audit history is super_admin-only, and even there it shows no family details.
- **Deletion:** members are deleted, not archived: no order or report refers to them. When an account is anonymised (account deletion, decision 46), a trigger on `profiles.anonymised_at` deletes the customer's members, the way notification tokens end today.
- The family data joins the privacy review in the launch checklist (M2 spec §3.5).

### 3. Customer API

- RPCs (SECURITY DEFINER, pinned `search_path`, customer role only through `private.require_customer()`, with `p_request_id`):
  - `customer_save_household_member(p_member_id, p_expected_version, p_display_name, p_age_group, p_request_id)` adds a member (`p_member_id` null) or changes one (row version required). The age group is required on every save; Member 1 gets one the first time the customer picks it. Adding past the limit is refused (`PT409`). The customer's profile row is locked while adding, so two adds at once can't pass the limit.
  - `customer_remove_household_member(p_member_id, p_expected_version, p_request_id)` deletes a member. Member 1 is refused (`PT409`).
- Edge Functions `save-family-member` and `remove-family-member` wrap them like `save-address` and `archive-address`: the shared envelope, request ids and error mapping.
- The app reads its members straight from the table through RLS, as it reads addresses.
- Shared Zod contracts in `packages/shared` (`family.ts`): the age groups and their labels, the member row, the two requests and their responses, and helpers for the display name, the list order and the counts per age group.

### 4. App

- The bottom bar becomes Home · Categories · Orders · Family · Account.
- The Family tab follows the four approved screens: signed out (sign in with phone), first visit (Member 1 picks an age group), the members list (summary card, members with an edit button, "Add a family member N of 10", the note about NIN reference amounts) and the add or edit sheet (optional name with the "Member N" hint, age group cards).
- The summary card's "Suggested for your family" box needs the daily amounts per age group, which arrive with the nutrition targets and packs (M2-4, M2-5). Until then the card shows the member count and the age group chips.
- Removing a member asks for confirmation first.

### 5. Tests

- pgTAP: owner-only reads, staff and anon see nothing, no direct writes, Member 1 on profile creation and in the backfill, the age group rule, the limit, version conflicts, Member 1 can't be removed, the audit redaction, deletion with the account; a role-matrix row.
- Integration tests for the two Edge Functions; shared unit tests for the helpers; mobile unit tests for the screens; a Maestro flow for adding, editing and removing a member.

## Consequences

- One new table and enum, two RPCs, two Edge Functions and one setting. No existing table changes shape.
- Pack and milk suggestions (M2-5, M2-6) read the members' age groups; Member 1 without an age group is left out of a suggestion until the customer picks one.
- The audit trail shows that a family changed, never what it holds.

## References

M2 spec §3; decisions 64, 83, 87, 91, 92; ADR-0011 (security model); ADR-0016 (account deletion); `docs/ui/m2-app/` (Family flow).
