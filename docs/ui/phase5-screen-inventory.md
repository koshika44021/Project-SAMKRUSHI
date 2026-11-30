# Phase 5 customer app: screen inventory for UI design

This is the list of screens the Android app needs for Phase 5 (browse, cart, sign-in, profile, addresses). Each screen lists its purpose, the data it shows, the actions available and the states to design.

The data and rules behind every screen already work. Only the visual design is missing.

Sources: ANDROID spec §4.1–§4.10, ADR-0013. iOS uses the same screens (IOS §5.1–§5.9).

## Ground rules that affect design

- **Prices** come from the server (whole rupees and paise, for example ₹20.00). The cart total is an **estimate**, labelled "Final amount confirmed at checkout".
- **Stock:** customers never see stock quantities. Each pack shows a status: **Available**, **Limited** or **Out of stock**. A quantity selector can't go above the server's maximum for that pack.
- **Packs:** products are sold in fixed packs (for example 500 g, 1 kg, 1 bunch, 6 pieces). Pack quantity changes in the pack's own steps.
- **Out-of-stock products** are hidden from home, category and search lists (founder decision 17). A product opened from a link still shows, marked "Out of stock".
- **Delivery date:** every product list is for one delivery date, from the PIN's next available dates. Show the selected date, and let the customer change it.
- **Brand:** logo and palette approved 2026-11-30 (business decision 26). Designs, tokens and components: [`design-system.md`](design-system.md).
- **Development placeholders:** store name and support contacts appear as "DEV — not real contact" until real values are provided.

## Screens

### 1. Splash and start-up

- **Purpose:** restores the saved sign-in, cart and PIN, and loads app settings.
- **Shows:** the logo and a short loading indicator.
- **States to design:**
  - loading;
  - no connection (Retry);
  - app version too old (Update, using the minimum supported version setting).
- **Goes to:** Home if a serviceable PIN is saved, otherwise the PIN check. Guests are never forced to sign in.

### 2. PIN check (serviceability)

- **Purpose:** checks whether we deliver to the customer.
- **Fields:** a 6-digit PIN. If signed in, the customer can also pick a saved address.
- **Results to design:**

  | Result             | What the screen shows                                    |
  | ------------------ | -------------------------------------------------------- |
  | Serviceable        | Zone name and next delivery dates, then Continue to Home |
  | Not serviceable    | "We don't deliver here yet"                              |
  | Temporarily paused | Shows the server's message                               |
  | Invalid PIN        | Inline error on the field                                |
  | No connection      | Retry                                                    |

### 3. Home

- **Shows:**
  - header and logo;
  - delivery PIN or area, and the delivery date, with a "Change" action;
  - search bar;
  - category chips or tiles;
  - available product cards;
  - cart shortcut with an item count;
  - account shortcut.
- **Product card:** image, name, pack label (for example "1 kg"), price, a status badge, and Add or a quantity stepper.
- **States to design:**
  - loading (skeletons);
  - empty ("Nothing available for this date", with a Change date action);
  - error with retry;
  - pull-to-refresh.

### 4. Category

- **Shows:** category name and the products in that category (same card as Home), loaded page by page.
- **States to design:** loading, empty, error, refresh.

### 5. Search

- **Shows:** a search field with a Clear action, and results as product cards. Results update as the customer types.
- **States to design:**
  - before typing (prompt or suggestions);
  - searching;
  - no results;
  - error;
  - offline, showing earlier results marked as possibly out of date.

### 6. Product detail

- **Shows:** image gallery, name, local name (if any), description, the pack options and the delivery date.
- **Each pack option shows:** pack label, price and a status badge.
- **Actions:** choose a pack and quantity (respecting the pack's minimum and step, never above the maximum), then Add to cart.
- **Must not show:** health, organic or nutrition claims. These are never shown unless verified.
- **States to design:** loading, out of stock, not found, error.

### 7. Cart

- **Each line shows:** image, name, pack, unit price, quantity stepper, line total and Remove.
- **Footer:** estimated subtotal, and a note that "Prices and stock are confirmed at checkout".
- **After sign-in**, every line is rechecked against the server and flagged, never changed silently. Line messages to design:

  | Flag                 | Message on the line                   |
  | -------------------- | ------------------------------------- |
  | No longer offered    | Remove to continue                    |
  | Out of stock         | Out of stock for the delivery date    |
  | Price changed        | Show the old and new price            |
  | Too many             | Only N available; reduce the quantity |
  | Quantity not allowed | Not allowed for this pack             |

- **States to design:**
  - empty cart;
  - checking;
  - issues present (the checkout button is disabled until resolved);
  - all good.
- **Checkout itself is Phase 6.** In Phase 5 the button only leads to sign-in.

### 8. Sign-in (phone)

- **Purpose:** phone number entry (+91, 10 digits), then Send code.
- **States to design:**
  - invalid number;
  - sending;
  - too many attempts (wait message);
  - network error.

### 9. Verification code

- **Shows:** a 6-digit code field, the phone number with a "Change number" action, and a resend countdown.
- **States to design:**
  - wrong code;
  - code expired;
  - too many attempts;
  - verifying;
  - success.
- **On success:** the app returns where the customer came from, for example the cart, with the cart kept.

### 10. Account / profile

- **Shows:**
  - name and phone (the phone is read-only);
  - email (optional);
  - links: Addresses, Order history (Phase 8), Support (Phase 8), Privacy, Terms, Delete account (Phase 8), Sign out.
- **Edit profile form:** name (required) and email (optional), with validation errors.

### 11. Address list

- **Shows:** saved addresses, each with:
  - a label (Home, Work or Other);
  - recipient name and phone;
  - address lines;
  - a "Default" badge if it is the default;
  - a serviceability badge if we can't deliver there.
- **Actions:** Add, Edit, Set as default and Remove. Remove asks for confirmation; it archives the address, and past orders are unaffected.
- **States to design:** empty (no addresses), loading, error.

### 12. Address form (add or edit)

- **Fields:**
  - label (Home, Work or Other);
  - recipient name, contact phone;
  - address line 1, line 2 (optional), landmark (optional);
  - locality / area, city, state, PIN;
  - "Make default" toggle.
- **After saving:** the server's serviceability result is shown. If we can't deliver there, the address is still saved and the screen says so.
- **States to design:** field errors, saving, "changed elsewhere, please reload" conflict.
- **Location:** the app does not ask for the customer's location.

## Navigation (proposal; your design can change it)

The proposal is bottom tabs: **Home · Search · Cart · Account**. Product detail, category, PIN check, sign-in and the address screens open on top of the tabs.
