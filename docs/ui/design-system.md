# SAMKRUSHI customer app: design system and screen handoff

The Android customer app designs live in Figma. This file is the build reference: it lists the tokens, components and screens, and maps them to the specs. Read it together with `phase5-screen-inventory.md` (behaviour and states) and ANDROID spec §4.

**Figma file:** [SAMKRUSHI — Android Customer App](https://www.figma.com/design/37OxZMdDeaZIodaB77wN6I) (Cigna organisation, created 2026-11-30)

| Page                     | What is on it                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------ |
| Foundations & Components | `Foundations` board (node `2:508`): logo, palette, type, shape. `Components` board (node `2:27`) |
| Screens                  | Seven flow boards, 57 screens at 360 × 800 dp (scrolling screens are drawn taller)               |
| Cover                    | Empty (not built yet)                                                                            |

All names, prices, PINs, slots, order numbers and contacts in the designs are `DEV` sample data taken from `supabase/seed/`. Never copy them into production code.

## Brand rules (business decision 26)

- **Logo:** `logo.png` (repo root). Transparent, tightly cropped exports: `docs/ui/brand/samkrushi-logo-color.png` (use on paper) and `samkrushi-logo-white.png` (use only on solid orange). The root `logo bg removed.png` has its checkerboard baked in; don't use it.
- **Colours:** only these four. Transparency of them is allowed (secondary text, tints, skeletons, dividers).

| Token          | Hex       | Use                                                                |
| -------------- | --------- | ------------------------------------------------------------------ |
| `color/orange` | `#F98029` | Primary buttons, active tab, selected chips, quantity plus, badges |
| `color/deep`   | `#CF490C` | Prices, out-of-stock, errors, cart count, "Change" links, emphasis |
| `color/paper`  | `#FDFDFD` | Every background and surface; text on deep orange                  |
| `color/ink`    | `#000000` | **Text and outlines only.** Never a background                     |

Opacity conventions: secondary text ink 60–70 %; placeholder ink 45 %; dividers ink 12 %; disabled controls whole element 40 %; tinted surfaces orange 14 %; skeletons orange 10–16 %. A screen dim (bottom sheet) is paper at 82 %, not black.

Text on orange is always black (contrast about 8:1). White text on `#F98029` fails contrast, so don't use it.

## Typography: Poppins

Load it with `@expo-google-fonts/poppins` (Regular, Medium, SemiBold). Poppins has the ₹ sign.

| Style        | Weight   | Size / line height             |
| ------------ | -------- | ------------------------------ |
| Display      | SemiBold | 26 / 34                        |
| Title        | SemiBold | 20 / 28                        |
| Heading      | SemiBold | 16 / 24                        |
| Body         | Regular  | 14 / 20                        |
| Body Medium  | Medium   | 14 / 20                        |
| Caption      | Regular  | 12 / 16                        |
| Label        | Medium   | 12 / 16                        |
| Label Strong | SemiBold | 12 / 16                        |
| Button       | SemiBold | 15 / 20                        |
| Price        | SemiBold | 15 / 20 (deep orange)          |
| Micro        | SemiBold | 10 / 12                        |
| Code         | SemiBold | 32 / 40 (delivery code digits) |

## Shape, spacing, icons

- **Leaf corner** (the brand shape, from the wheat leaf in the logo): radius 20 on top-left and bottom-right, 6 on top-right and bottom-left. Used for cards, primary buttons, state badges and the active-tab indicator. Small controls use 14/4, 12/4 or 16/5 in the same pattern.
- Inputs and search use a uniform radius of 14. Chips, tags and toggles are pills.
- Outlines are 1.5 px ink. A focused input has a 2 px orange outline; an error input has a 1.5 px deep-orange outline.
- Screen padding is 16. Section gap is 12–16. Product grid: 2 columns of 160, gap 8.
- Icons: Lucide outline, 24 px, stroke 1.75, black. Use `lucide-react-native`. Names: home, search, shopping-bag, user, map-pin, chevron-*, plus, minus, x, trash-2, calendar, clock, check, wifi-off, refresh-cw, package, truck, phone, mail, headphones, file-text, shield, log-out, pencil, circle-alert, info, briefcase, clipboard-list, credit-card, banknote, message-circle, image, arrow-right, lock, bell, key, smartphone, ban, circle-pause, carrot, apple, leaf, citrus, cherry, egg, salad.
- The Android status bar and gesture bar in the frames are OS chrome. Don't build them.

## Components (Figma `Components` board)

Map each one to a React Native component in `apps/mobile` and keep the same names.

| Component     | Node    | Variants / properties                                                                                                                                    |
| ------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App Bar       | `2:321` | Title, Show Back, Show Action, Action Icon                                                                                                               |
| Bottom Nav    | `2:336` | Active = Home / Search / Cart / Account; Cart Count, Show Cart Count                                                                                     |
| Button        | `2:469` | Style = Primary / Secondary / Ghost / Disabled; Label, Show Icon (trailing arrow)                                                                        |
| Tag           | `2:498` | Style = Dot (Available) / Orange (Limited) / Deep (Out of stock, Cancelled) / Outline (Default, Paid, Delivered); Label                                  |
| Input         | `3:64`  | State = Default / Empty / Focused / Error; Label, Value, Helper, Show Helper                                                                             |
| Chip          | `3:85`  | Selected = No / Yes; Label                                                                                                                               |
| Search Bar    | `3:90`  | State = Empty / Typing; Query                                                                                                                            |
| Cart Control  | `3:115` | State = Add / Stepper / Unavailable; Qty                                                                                                                 |
| Product Card  | `3:140` | Status = Available / Limited × Cart = Add / In cart; Name, Pack, Price, Produce (image placeholder)                                                      |
| Skeleton Card | `3:225` | Loading placeholder for Product Card                                                                                                                     |
| Cart Line     | `3:235` | Name, Pack, Line Total, Produce, Show Issue, Issue (revalidation message)                                                                                |
| List Row      | `3:273` | Icon, Label, Value, Show Value, Show Chevron                                                                                                             |
| Address Card  | `3:283` | Label Icon, Label, Show Default, Recipient, Lines, Show Not Serviceable, Show Actions                                                                    |
| Order Card    | `3:305` | Status = Active / Delivered / Cancelled; Order No, Delivery, Items, Total                                                                                |
| State Message | `3:353` | Icon, Title, Body, Show Action (+ nested Button label). Used for every empty, error and offline state                                                    |
| Info Note     | `3:370` | Icon, Text. Orange-tint inline note                                                                                                                      |
| Choice Row    | `3:382` | State = Default / Selected / Disabled; Icon, Show Icon, Title, Subtitle. One pattern for packs, slots, payment, substitution, address and reason pickers |
| Date Pill     | `3:411` | Selected = No / Yes; Day, Date, Month                                                                                                                    |
| Timeline Step | `3:424` | State = Done / Current / Upcoming; Title, Time, Show Time, Show Line. Order tracking and refund status                                                   |

The product image area is an orange-tint tile with a produce icon. It is a placeholder for real product photos (`product-images` bucket).

## Screens (Figma `Screens` page)

| Flow board              | Node      | Screens                                                                                                                                                     | Spec                  |
| ----------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| 01 · Start & location   | `5:2`     | Splash, No connection, Update required, PIN check, Serviceable, Not serviceable, Paused, Invalid PIN, PIN offline                                           | §4.1–4.2              |
| 02 · Browse             | `6:221`   | Home (scroll), Loading, Nothing for this date, Error, Change delivery date (sheet), Category, Search start / results / no results / offline                 | §4.3–4.5              |
| 03 · Product & cart     | `8:1130`  | Product detail, Out of stock, Not found, Cart guest, Cart checking, Cart issues, Cart empty                                                                 | §4.6–4.7              |
| 04 · Sign-in            | `10:1776` | Phone, Invalid number, Too many attempts, Code, Wrong code, Code expired                                                                                    | §4.8                  |
| 05 · Checkout & payment | `10:2065` | Address, Slot, Review (scroll), Order changed, Payment, Confirming, Not completed, Order placed                                                             | §4.11–4.15, §4.19     |
| 06 · Orders             | `11:2142` | My orders, No orders yet, Order detail (scroll), Delivery code, Cancel order, Cancelled + refund                                                            | §4.16–4.18, §4.22     |
| 07 · Account & support  | `12:2410` | Account, Account guest, Edit profile, Addresses, No addresses, Address form (scroll), Edit conflict, Help & support, Raise a ticket, Ticket, Delete account | §4.9–4.10, §4.20–4.21 |

Navigation: bottom tabs Home · Search · Cart · Account (as proposed in the screen inventory). Product, category, PIN, sign-in, checkout, orders, addresses and support open on top of the tabs, with the App Bar and no bottom nav.

## Copy that depends on open decisions

These strings in the designs are placeholders. Keep them server-driven or `DEV`-labelled:

- support phone, email and hours; help topics (decision: store/support contacts);
- cancellation reasons ("Reasons are DEV placeholders until approved");
- account-deletion retention text (privacy/retention decision);
- delivery fee and tax lines on Review (server quote; amounts shown are DEV samples);
- the order and ticket number formats `DEV-ORD-0001` / `DEV-TKT-0001` (no format decided);
- substitution options: only "No substitutions" is enabled (dev default, §4.19).

## Known gaps in the Figma file

The Figma MCP call limit for a View seat was reached on 2026-11-30, so these were not finished:

- The Sign-in (`10:1776`) and Orders (`11:2142`) boards were built with the same tested helpers but were not visually checked afterwards.
- In some Input instances with State = Empty, the placeholder may render at full black instead of 45 %. Build it at 45 % ink.
- On the Components board, a variant's default label shows the first variant's text (for example, all Tag variants say "Available"). Instances in the screens carry the right labels.
- The Cover page is empty.
- Not designed: policy text pages (privacy, terms, delivery, refunds), notification preferences, app icon / adaptive icon.
