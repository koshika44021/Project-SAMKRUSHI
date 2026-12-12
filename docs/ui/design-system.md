# SAMKRUSHI customer app: design handoff (v2, production style)

The Android customer app is designed in the style of bigbasket, Blinkit and Zepto (the user's reference screenshots are in `Photos-1-001/`, not committed). This replaces the v1 designs from 2026-11-30, which the user rejected.

**Figma:** [SAMKRUSHI — Android App (Production designs)](https://www.figma.com/design/F5vJaQPSz3Z0830sW2zpvN). It has one page per flow, imported from the HTML mockups. The v1 file (`37OxZMdDeaZIodaB77wN6I`) is obsolete.

**Source of truth:** `docs/ui/mockups/`. The mockups are plain HTML/CSS, so exact sizes, colours and spacing can be read from `style.css`.

| Path                     | What                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| `mockups/index.html`     | Every screen on one board (`?flow=1`…`6` shows one flow)                                   |
| `mockups/style.css`      | Tokens and component styles                                                                |
| `mockups/screens.js`     | Screen templates and sample content                                                        |
| `mockups/out/*.png`      | Rendered screens at 2× (29 files)                                                          |
| `mockups/img/cut/*.png`  | Transparent product cut-outs (512 px)                                                      |
| `mockups/img/raw/*.jpg`  | Source photos; banners and leafy greens are used as photos                                 |
| `mockups/img/CREDITS.md` | Licences and authors (Wikimedia Commons). Keep it with the images                          |
| `mockups/tools/`         | `cutout.mjs` (background removal), `render.mjs` (PNG export), `capture.mjs` (Figma import) |

Preview: `python -m http.server 5178 --directory docs/ui`, then open `http://127.0.0.1:5178/mockups/`.
Re-render: `PLAYWRIGHT_BROWSERS_PATH=%LOCALAPPDATA%\ms-playwright node docs/ui/mockups/tools/render.mjs`.

All product names, prices, addresses, order numbers and rider names are illustrative sample content. Real values come from the backend; never hard-code them (AGENTS.md).

## Screens

| Flow                    | Screens                                                                                              | Spec                   |
| ----------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------- |
| 01 · Welcome & location | Splash, PIN check, We deliver here, Not serviceable, Login (phone), OTP                              | §4.1–4.2, §4.8         |
| 02 · Shop               | Home (full scroll), Categories, Category listing, Search, Product detail (full scroll)               | §4.3–4.6               |
| 03 · Cart & checkout    | Cart (full scroll), Choose slot sheet, Choose address sheet, Payment, Order placed, Empty cart       | §4.7, §4.11–4.15       |
| 04 · Orders             | My orders, Order tracking with delivery code (full scroll)                                           | §4.16–4.18, §4.22      |
| 05 · Account            | Account (full scroll), Address book, Add address, Help & support                                     | §4.9–4.10, §4.20       |
| 06 · States             | No internet, Out of stock, Cart changed after sign-in, Payment pending, Payment failed, Cancel order | §4.6–4.7, §4.14, §4.18 |

## Visual system

**Colours** (business decision 26: orange, white and black only; tints of orange and transparent black are used for depth).

| Token   | Value             | Use                                                                       |
| ------- | ----------------- | ------------------------------------------------------------------------- |
| orange  | `#F98029`         | Header gradient start, primary buttons, steppers, cart bar, active states |
| deep    | `#CF490C`         | Header gradient end, ADD text, links, prices of note, warnings            |
| white   | `#FDFDFD`         | Screen background                                                         |
| ink     | `#000000`         | Text, icons, secondary dark buttons and tags                              |
| ink-2/3 | black 62 % / 42 % | Secondary and tertiary text                                               |
| line    | black 8 %         | Card borders and dividers                                                 |
| tint    | `#FFF4EC`         | Product and category image tiles, selected cards, info strips             |
| tint-2  | `#FFE9D9`         | Active tab bubble, soft tags                                              |
| surface | `#F7F5F3`         | Grouped page background behind white cards                                |

**Type:** Poppins 400/500/600/700. Screen title 22/700, section title 18/700, card name 13/500, price 15/700, caption 11–12/500.

**Layout and components** (all in `style.css`):

- **Home header:** orange gradient with white text, showing "Delivery / Tomorrow, 6–8 AM", the address line with a chevron, and an avatar. A white sheet with a 24 px top radius overlaps it and holds the search bar (48 px, radius 14, mic icon) and the image category tabs (active tab: tint gradient plus a 3 px orange underline).
- **Banner carousel:** 300 × 168, radius 18, photo with an orange-to-transparent gradient, white pill CTA, and dot indicator.
- **Category grid:** 4 columns, square tint tiles (radius 16) with product cut-outs, label below.
- **Product card** (`.pc`): 138 px wide in rows, half width in grids. Square tint tile (radius 14) with the cut-out at 84 %. An ADD button (white, 1.5 px orange border, deep text, radius 9) overlaps the bottom-right edge and turns into an orange stepper. Below it: pack pill, price, two-line name, then a delivery line or "Only N left" in deep orange.
- **Floating cart bar:** orange, radius 16, above the bottom nav, with item thumbnails, "N items · ₹total", slot, and a "View cart ›" pill.
- **Bottom nav:** Home · Categories · Orders · Account. The active tab sits in a `tint-2` bubble with a deep-orange icon. Search lives in the header; the cart is reached through the cart bar.
- **Cart:** slot card, item card with steppers, "Don't forget" row, bill details (dashed divider), cancellation policy, sticky address strip and a "₹total / Proceed to pay" button.
- **Sheets:** dim black 45 %, radius 24 top, grabber, title with close.
- **Order tracking:** gradient status card with the delivery code in a white inset; vertical timeline (done = orange filled, current = ring).
- **Account:** tint gradient top with a big avatar, three quick tiles, a black promo card, grouped list cards.

## Copy that depends on open decisions

These are placeholders in the mockups and must come from the server or wait for a founder decision: delivery slot windows and the 11 PM cutoff, delivery fee, the cancellation policy text, the quality/returns line on product detail, support hours and channels, cancellation reasons, COD availability, and the order ID format.

## Implementation notes (Android app, Phase 5)

The app in `apps/mobile` follows these designs: tokens in `src/theme/tokens.ts`, shared pieces in `src/components/`, screens in `src/app/`.

**Where the build differs from the mockups, on purpose.** Everything below either has no backend yet or would state an unverified claim (AGENTS.md: never invent business values).

| Mockup element                                                                      | In the app                                                                     | Why / when                                            |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------- |
| "Notify me" buttons (not serviceable, out of stock)                                 | Left out                                                                       | No notification backend until Phase 9                 |
| Voice search (mic), Filter and "Under ₹30" chips                                    | Left out; Sort works (on screen only)                                          | No backend support                                    |
| "Most ordered in your area", "Trending near you"                                    | Rails per category group; recent searches and categories in Search             | No order data yet                                     |
| Banner copy ("Picked at dawn, at your door by 8 AM")                                | Staff-managed `home.banners` setting; the DEV seed has labelled sample banners | A delivery promise is a business decision             |
| "Harvested the day before delivery", quality policy row, "Sourced from farms near…" | Left out                                                                       | Unverified claims / policy is open                    |
| Delivery fee, cancellation policy                                                   | "Shown at checkout"; estimated total only                                      | Fees and policy are open; the server quote is Phase 6 |
| Proceed to pay                                                                      | Sign-in → address → "Checkout is coming soon"                                  | Checkout is Phase 6                                   |
| Orders, order tracking, help tickets, delete account                                | Orders tab shows "No orders yet"; Help lists the configured contacts           | Phases 6–8                                            |
| Meet-the-farmers card (Account)                                                     | Left out                                                                       | No content source                                     |
| Address form                                                                        | Adds **State** (required by the address model, master §5)                      | Data model                                            |
| OTP hint "We'll read the code automatically"                                        | "Your phone may offer to fill in the code"                                     | Autofill is a suggestion, not guaranteed              |

Bundled photos (PIN check, results, empty states) are credited in Account › Image credits (`assets/images/photos/CREDITS.md`). Product and category photos come from the backend (`product-images` bucket). Locally, `pnpm dev:storefront` uploads the mockup photos and adds DEV supply.

## Implementation notes (Android app, Phase 6 checkout)

Built from designs 12 (cart as order review), 15 (payment), 16 (order placed), 18 (my orders), 19 (order status), 26 (cart changed), 27 (confirming) and 28 (payment failed). Deviations:

- **Bill details (12):** shown from the server quote once the customer is signed in and has an address and a slot; before that the cart shows an estimate. The tax line reads "Prices include applicable taxes" (prototype: tax-inclusive, no GST configured).
- **Cancellation policy card (12):** shows the published policy title and version with a link, not free text; the policy text itself is a founder/legal decision.
- **Payment methods (15):** the chips read UPI, Cards and Net banking instead of card brands, because the enabled methods depend on the Razorpay account (founder decision). COD shows "Not available for this order" while it is disabled.
- **Payment hand-off:** the hosted Razorpay page opens in Custom Tabs; locally it shows a DEV payment simulator panel.
- **Not completed (28 variant):** closing the payment page without paying shows "You haven't paid yet" with the same hold time and retry.
- **Order status (19):** no delivery-code card or rider line (Phase 7). The help and invoice buttons are replaced by a help link; customer cancellation requests arrive in Phase 8.
- **My orders (18):** "Delivery code", "Reorder" and "Get help" actions arrive in Phases 7–8; cards show "Track order" or "Complete payment".

## Implementation notes (Android app, Phase 8 support)

Built from designs 23 (help & support) and 29 (cancel order). Deviations and additions:

- **Cancel order (29):** the reasons match the design; "Other reason" adds a text field (3+ characters). Once picking has started the sheet says the team will confirm and the button reads "Request cancellation"; the order screen then shows "Cancellation requested" (or the team's note if it is rejected).
- **Help & support (23):** the recent-order card uses the latest order from the Orders list. "Report an issue" opens a new chat about that order. The four topics open a new chat with the topic chosen; "Something else" is offered on the chat form. "Chat with us" opens the customer's chat list; "Call us" is disabled until a phone number is configured, and the hours and email come from settings (DEV placeholders, decision 45).
- **Not in the mockups (built in the design system's style):** chat list, new chat (topic chips, optional order chip, message, up to three photos), chat thread (customer bubbles in orange tint, support replies in white cards), and Delete account (what happens, blockers, code re-verification, request status, withdraw). The order screen has "Get help with this order" and a "Cancel order" button when allowed.
- **Reorder** is not built (not in ADR-0016).

# Admin web portal: design handoff (2026-12-02)

Desktop designs for `apps/admin-web` (WEB_ADMIN spec), with the same brand palette and Poppins type as the app. The layout follows production back-office tools: a light sidebar, white cards on a warm grey surface, dense tables, and drawers and modals for edits.

**Figma:** [SAMKRUSHI — Admin Web Portal](https://www.figma.com/design/GyEkt7vUM9s5S40SNUinYb), one page per flow.

**Source of truth:** `docs/ui/admin-mockups/` (`index.html`, `style.css`, `screens.js`, 20 renders in `out/` at 1.5×; `out/` is git-ignored, so re-render after a fresh clone). Product photos are reused from `mockups/img/` (see its `CREDITS.md`).

Preview: open `http://127.0.0.1:5178/admin-mockups/` with the same static server.
Re-render: `MOCKUP_DIR=admin-mockups node docs/ui/mockups/tools/render.mjs`. Figma import: `MOCKUP_DIR=admin-mockups node docs/ui/mockups/tools/capture.mjs <promptId> <flow>:<captureId> …`.

Every name, phone number, code, quantity, amount, slot and timestamp is illustrative sample content. Settings explicitly shows slots, cutoff and capacity as DEV placeholders.

## Screens

| Flow                     | Screens                                                                                                         | Spec phase |
| ------------------------ | --------------------------------------------------------------------------------------------------------------- | ---------- |
| 01 · Access              | Sign in                                                                                                         | 3          |
| 02 · MVP                 | Overview, Farmers, Farmer detail, Register farmer (duplicate phone), Products & availability, Add supply drawer | 3          |
| 03 · Procurement & stock | Purchase orders (shortfall cards), Receive goods (reconciliation error), Inventory & batches                    | 4          |
| 04 · Orders & dispatch   | Orders, Order detail, Dispatch board (kanban), Rider deliveries (mobile web), Rider delivery code               | 6–7        |
| 05 · Finance & support   | Payments & refunds (payment exceptions), Support (ticket inbox with internal notes)                             | 6, 8       |
| 06 · Admin               | Staff & roles (add staff modal), Audit history (before/after drawer), Settings (delivery slots)                 | 3, 9       |

## Layout and components (all in `admin-mockups/style.css`)

- **Frame:** 1440 wide (900 tall unless the content needs more). Sidebar 248 px; header 68 px; content padding 24/28 px.
- **Sidebar:** logo plus an ADMIN tag, then grouped navigation (Overview · Catalog & supply · Operations · Orders · Customers · Finance · Admin). The active item has a tint background, deep-orange text and a 3 px orange bar on the left. Count badges are deep orange. The signed-in user and sign-out sit at the bottom. Hide items the user's roles can't open.
- **Header:** global search with a Ctrl K hint, the server business-date chip (tint with orange outline, IST), notifications and help.
- **Page head:** breadcrumb, 22/700 title, one-line explanation of the rule that governs the page, actions on the right (primary orange, secondary white with outline).
- **KPI cards:** four per row, label plus a tinted icon, 28/700 value with unit, and a one-line context below.
- **Tables:** uppercase 11 px headers on the surface colour; 13 px rows; cells don't wrap; numbers right-aligned in tabular figures; product cells have a tint thumbnail and a sub-line; row action menu (⋯); pager at the bottom.
- **Status pills:** `ok` (tint, deep text), `go` (orange, white text), `dk` (black, for terminal states such as cancelled or recalled), `out` (outline), `warn` (outline, deep text), `mute` (grey). Each pill starts with a dot.
- **Forms:** 44 px inputs with radius 10; the focus state has an orange ring; the error state has a deep-orange border and a message below; required labels end with " *".
- **Overlays:** right drawer 480 px for create and edit (supply, audit event) and a centred 520 px modal for short forms (add staff). Both use a 45 % black scrim.
- **Reason prompts:** every change that the spec says needs a reason is shown with a reason field or a "Confirm with reason" step.

## Rules shown in the designs

The backend stays authoritative, so the screens only display what it decides. For example: a purchase order doesn't change stock; only accepted quantity becomes sellable; accepted + rejected + damaged must equal received before posting; refunds show "being processed" until the provider confirms; and phone numbers are masked for viewers.

# Release m2 designs (rev 3 in review, 2026-12-12)

Mockups for the m2 features (decision 62). They reuse the m1 styles, fonts, colours and components: each m2 board loads the m1 stylesheet and screen helpers, then adds its own screens. Nothing is built until the founder approves the designs.

- Rev 2 (2026-12-12) applies the founder's review 1 (decisions 77–86): compact spacing on every screen, nutrient values on every product, the size dropdown, high and low arrows, the Packs | Milk switch, and the wallet and delivery-code rules.
- Rev 3 (2026-12-12) applies review 2 (decisions 87–90): double-chevron arrows with a neutral grey for "low", one daily amount for every child, and milk suggestions for the family.

**Figma** (Cigna organisation; the m1 files are untouched). Each file has one page. The top row holds the current frame of every flow, in order. The row below keeps the rev 2 frames that rev 3 replaced, named "… · rev 2 (superseded)", until the founder agrees to delete them. The rev 1 frames that rev 2 replaced were deleted with the founder's approval (2026-12-12).

| File                                                                                            | Current frames (review these)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Superseded rev 2 frames (node ids)        |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| [SAMKRUSHI — M2 Android App (review)](https://www.figma.com/design/vzPtI2tXal18wmnNhYXRap)      | [A Family](https://www.figma.com/design/vzPtI2tXal18wmnNhYXRap?node-id=21-2) · [B Shop and packs](https://www.figma.com/design/vzPtI2tXal18wmnNhYXRap?node-id=22-2) · [C Nutrient values](https://www.figma.com/design/vzPtI2tXal18wmnNhYXRap?node-id=23-2) · [D Milk and wallet](https://www.figma.com/design/vzPtI2tXal18wmnNhYXRap?node-id=24-2) (rev 3) · [E Account](https://www.figma.com/design/vzPtI2tXal18wmnNhYXRap?node-id=16-2) (rev 2)                                                                                                                                                                                                                                                                                                                                                            | A `12-2` · B `13-2` · C `14-2` · D `15-2` |
| [SAMKRUSHI — M2 Admin Web Portal (review)](https://www.figma.com/design/kgDm2qR2L2MErq1sGxeIvc) | [A Search, notifications and customers](https://www.figma.com/design/kgDm2qR2L2MErq1sGxeIvc?node-id=3-2) (rev 1) · [B Orders with packs](https://www.figma.com/design/kgDm2qR2L2MErq1sGxeIvc?node-id=14-2) (rev 2) · [C Milk](https://www.figma.com/design/kgDm2qR2L2MErq1sGxeIvc?node-id=5-2) (rev 1) · [D Nutrient values](https://www.figma.com/design/kgDm2qR2L2MErq1sGxeIvc?node-id=25-2) (rev 3) · [E Procurement & inventory](https://www.figma.com/design/kgDm2qR2L2MErq1sGxeIvc?node-id=7-2) (rev 1) · [F Customers & finance](https://www.figma.com/design/kgDm2qR2L2MErq1sGxeIvc?node-id=16-2) (rev 2) · [G Admin](https://www.figma.com/design/kgDm2qR2L2MErq1sGxeIvc?node-id=26-2) (rev 3) · [H Public pages & account](https://www.figma.com/design/kgDm2qR2L2MErq1sGxeIvc?node-id=18-2) (rev 2) | D `15-2` · G `17-2`                       |

**Source of truth:** `docs/ui/m2-app/` (28 screens in 5 flows) and `docs/ui/m2-admin/` (35 screens in 8 flows). Each has `index.html`, `m2.css`, `screens.js` (shared helpers and the first flows) and `screens-2.js` (the other flows and the board). Renders go to `out/`, which is git-ignored.

- Preview: `python -m http.server 5178 --bind 127.0.0.1 --directory docs/ui`, then open `http://127.0.0.1:5178/m2-app/` or `/m2-admin/` (`?flow=N` shows one flow).
- Render: `MOCKUP_DIR=m2-app node docs/ui/mockups/tools/render.mjs` (phone boards at 2×, admin boards at 1.5×; `MOCKUP_SCALE` overrides).
- Figma import, per flow: ask the Figma MCP tool `generate_figma_design` for a capture ID on the file key (no node id), run `MOCKUP_DIR=<dir> node docs/ui/mockups/tools/capture.mjs <promptId> <flow>:<captureId> …` with the static server running (jobs separated by spaces), then poll each ID until it completes. Each import adds a new frame named after the page title, which is `<flow title> · rev N` when `?flow=N` is set. For a new revision, change `REV` in both `screens-2.js` files first, then rename the frames it replaces to "… · rev N (superseded)".

## Display rules (reviews 1 and 2)

These rules apply to every m2 app screen, and to m1 screens when m2 work touches them (decisions 84–88). The CSS is at the end of `docs/ui/m2-app/m2.css`, after the "Rev 2" comment. The helpers are in `docs/ui/m2-app/screens.js`: `nutCard` and `pcN` for product cards, `nutLine`, `clineN` and `qlineN` for product rows, `arw` for the arrows.

- **Compact density (decision 86).** Smaller spacing, cards and type, so customers scroll less. Main sizes: search field 40 px high, app bar 50 px, sections 12 px apart, product card image 100 px, ADD button and stepper 28 px; section titles 15 px, product names 12 px, prices 14 px, row names 13 px, secondary text 11 px.
- **Nutrient values on every product (decision 84).** Values are for the size shown, scaled from the IFCT values per 100 g of edible portion.
  - Product cards (Home rails, categories, listings, search, "You may also like"): two lines with energy, protein, carbs and fibre (9.5 px), then up to three highlights with arrows (10 px).
  - Product rows (pack lines, order lines, suggestions, "Fill my pack"): one line with energy, protein and the main highlight (10 px).
  - Product detail: the four key values as small tags right under the name (22 px high, 10.5 px type), a highlights row with arrows, and "All nutrients" as a compact three-column grid of all 13 values. The IFCT citation and the disclaimer stay on product detail and in "About these values".
- **Arrows (decisions 84, 88).** High in: a green (`#15803D`) double chevron pointing up, after the founder's sample icon. Low in: the same shape pointing down in a neutral grey, the m1 `--ink-2` (`rgba(0,0,0,.62)`). The shapes are Lucide `chevrons-up` and `chevrons-down`, which the app already ships with `lucide-react-native`. The mockups crop them to the glyph (viewBox `4 4 16 16`) and use a stroke width of 4. Green is the only colour outside the orange palette (an exception to decision 26).
- **Size dropdown (decision 85).** A small dropdown (34 px) replaces the size boxes on product detail. The open menu lists the sizes with their prices, up to 5 kg. Product cards show the size with a dropdown arrow.
- **Suggestions (decisions 71, 87, 89).** Packs: grams of vegetables and fruit per member per day × the pack's days. Milk: millilitres per member per day. The amounts per age group are set in Settings › Nutrition targets: Teen and Adult 400 g vegetables and 100 g fruit; milk 500 ml for Child and Teen and 300 ml for Adult; one amount for every child, proposed as 250 g vegetables and 100 g fruit. The sample family (2 adults, 1 teen, 1 child) needs 4.4 kg of vegetables and 1.2 kg of fruit for a 3-day pack, and 1.6 L of milk a day.

## What the m2 designs add

**App**

- Bottom bar Home · Categories · Orders · Family · Account.
- Family: members with an optional name ("Member N" by default) and an age group (Child 0–12 · Teen 13–18 · Adult above 18, decision 83). The account holder is Member 1. The family card shows the suggestion for a 3-day pack and for milk a day.
- Shop and packs: a Packs | Milk switch at the top of Home (decision 77), a pack selector under the search bar (3 days by default), a compact family strip with "Fill my pack", compact Categories and Search screens, and a floating pack bar. My packs shows one card per pack with a tick. The ticked packs become one order with one payment, one delivery slot and one delivery fee (decision 78), and the wallet can pay for them (decision 81). The pack reminder goes out at 8:30 AM on the pack's last day (decision 83).
- Nutrient values: the display rules above, plus the "About these values" sheet.
- Milk and wallet: a family milk suggestion on Home › Milk (a meter against tomorrow's booking) and on Book milk (with the closest one-size bookings), calendar booking up to the same date next month (the last day of a shorter month), a day editor, upfront payment with the wallet, My milk with cancel until midnight before each day, the wallet ledger (no expiry, no withdrawal) and the delivery code. A pack in the same delivery uses the same code (decision 79).
- Account: Wallet, My milk and Family rows. Deleting the account waits until the wallet is ₹0, and a screen explains the pending balance (decision 82).

**Admin**

- Sidebar: Milk (under Orders) and System health (under Admin) are new. Cancellation requests, payment exceptions, COD cash, wallets, account deletions, expenses, packs and nutrition targets are tabs of existing pages.
- Global search overlay (Ctrl K), notifications popover, Customers list and detail.
- Packs wherever orders appear: order list chips, order detail by pack, the pick list plus per-pack packing and labels, and dispatch and rider stops that include milk. A customer's pack and milk in one delivery show one code. A failed milk delivery offers Redeliver and Credit wallet (decisions 79–80).
- Milk bookings by date (demand against the daily limits) and products & limits with an edit drawer.
- Products & availability gains a Nutrition view with the IFCT match editor. Highlights carry the arrows.
- Wallets (under Payments & refunds) with an "Adjust wallet" drawer to add a credit or record a payout, each with a reason (decision 81). Account deletions and the public delete-account page state the wallet rule (decision 82).
- Settings › Nutrition targets: one row per app age group with vegetables, fruit and milk. Child is "Proposed"; Teen and Adult are "Approved" (decision 90).
- Pages that had no m1 mockup: receiving list, new purchase order, purchase order detail, batch detail, exceptions, account deletions, COD cash, reports and expenses, system health, settings (fees & limits, packs, nutrition targets, policies), the public payment, privacy and delete-account pages, no access, and change password.

## Sample content and open points

- Every name, number, price, nutrient value and code is sample content. Prices follow the prototype decisions (delivery fee ₹50, decision 31); the m1 mockups showed ₹20.
- Review 1 settled the assumptions that rev 1 made (decisions 77–86), and review 2 settled four more (decisions 87–90).
- Still open, and labelled DEV or "Proposed" in the mockups (`docs/business-decisions.md` › "Open decisions for release m2"): the Child amount (proposed 250 g vegetables and 100 g fruit), whether babies under 1 are left out of suggestions, which bookings to offer when the milk suggestion doesn't match a bottle size, the "High in …" rule and the disclaimer text, milk types and prices, pack pricing rules, and the new "Packs" and "Milk and wallet" reports.
