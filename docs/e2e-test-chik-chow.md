# End-to-End Test Checklist — Restaurant "CHIK CHOW"

A role-by-role manual/agent test script for OG (customer app), KREW (restaurant/admin/driver app), and the web app. All three are thin clients over the **same backend API**, so these checks validate the shared business logic. UI rendering must be confirmed on the actual app surfaces (Flutter OG, React Native KREW, Angular/web-krew web).

**Test restaurant:** `CHIK CHOW` (not in the seed — created during Restaurant Owner setup below).

---

## 0. Environment Setup

1. `backend/.env` from `.env.example` — set `DATABASE_URL` (local Postgres) + any `JWT_SECRET`. `NODE_ENV=development`.
2. Create the database. Migrations auto-run on server startup (`backend/src/server.ts`), or run `npm run db:migrate`.
3. `npm run db:seed` (baseline zones/demo data).
4. `npm run dev` in `backend/` → serves on `:8080`.
5. Dev OTP: `POST /api/v1/auth/otp/request {phone}` returns `devCode` in the response body — use it to verify, no real SMS needed.

Reference driver script: `backend/scripts/local-test.sh` exercises every role's API and is a good harness to extend.

**Login helper (every role):**
```
POST /api/v1/auth/otp/request   { "phone": "<phone>" }            → { devCode }
POST /api/v1/auth/otp/verify    { "phone", "code": devCode, "role" } → { token }
```
Suggested test phones: super_admin `+919999999999`, restaurant `+916666666666`, driver `+917777777777`, customer `+918888888888`.

---

## 1. Restaurant Owner Agent — CHIK CHOW setup & operations

### 1a. Onboard CHIK CHOW
- [ ] Login as `restaurant`.
- [ ] `POST /api/v1/restaurants/onboarding` with name **"CHIK CHOW"**, address, contact, cuisine "Chinese". → `201`, `onboarding_status=submitted`, `approval_status=pending`.
- [ ] `GET /api/v1/restaurants/mine` returns CHIK CHOW with the four new flags **defaulting to `true`**: `supports_delivery`, `supports_pickup`, `supports_dine_in`, `supports_quick_dine_in`.

### 1b. Menu
- [ ] `POST /api/v1/restaurants/:id/menu` — add several items (e.g. "Chilli Chicken", "Veg Hakka Noodles", "Schezwan Fried Rice") with `pricePaise`, `isVeg`, `cuisineType`.
- [ ] `GET /api/v1/restaurants/:id/menu` returns them, and each row carries the restaurant's `supports_*` flags.
- [ ] (KREW UI) Menu items render; veg/non-veg indicators correct.

### 1c. Order Types card (NEW feature)
- [ ] (KREW Profile screen) "Order Types" card shows 4 toggles: Delivery, Pickup, Dine-In, **Instant Table**.
- [ ] Toggle **Pickup OFF** → `PATCH /api/v1/restaurants/mine/order-types {supportsPickup:false}` → `200`, `supports_pickup:false`.
- [ ] Try to turn **all four OFF** → last one is blocked with `400 "At least one order type must remain enabled"` (and KREW shows the "At least one required" alert; toggle rolls back).
- [ ] Re-enable Pickup before later steps, or leave OFF and verify customer-side gating (section 3d).

### 1d. Open/Closed + order handling
- [ ] `PATCH /api/v1/restaurants/mine/active {isActive:true}` → restaurant appears in customer trending.
- [ ] After a customer places an order (section 3): `GET /api/v1/restaurants/:id/orders` shows it as active.
- [ ] `PATCH /api/v1/restaurants/orders/:orderId/decision {decision:"accepted"}` → status `accepted`; customer gets push/notification.
- [ ] Quick dine-in / Instant Table order: `POST /api/v1/restaurants/orders/:orderId/serve` → status `completed`.
- [ ] `GET /api/v1/restaurants/:id/earnings` reflects delivered orders.

---

## 2. Super Admin Agent — approval & oversight

- [ ] Login as `super_admin`.
- [ ] List pending restaurants and **approve CHIK CHOW** (`approval_status → approved`). (KREW/web admin "Restaurants" → Approve; API client method `updateRestaurantApproval`.)
- [ ] Confirm CHIK CHOW now `approval_status=approved` via `GET /api/v1/restaurants/mine` (owner) and admin restaurant list.
- [ ] Admin dashboard / platform analytics load without error.
- [ ] (Optional) Create a platform offer (e.g. `WELCOME50`) and confirm it appears for the customer.
- [ ] Verify order-type flags are visible/consistent in the admin order views (Instant Table label, not "Dine Now").

> CHIK CHOW must be **approved** before it shows up in customer search/trending. Do this before section 3.

---

## 3. Customer Agent (OG app) — discovery, gating & ordering

### 3a. Discovery
- [ ] Login as `customer`.
- [ ] `GET /api/v1/restaurants/trending` includes CHIK CHOW (post-approval, `is_active=true`) with `supports_*` flags.
- [ ] `GET /api/v1/restaurants/search?q=chik` finds it.
- [ ] (OG UI) Home shows CHIK CHOW card; tapping opens the menu.

### 3b. Per-restaurant order-type selector (NEW feature)
- [ ] On CHIK CHOW's menu, the **order-type selector shows only the enabled types** (from section 1c). If Pickup is OFF, Pickup is not offered.
- [ ] Selecting a type updates the cart mode; it carries into checkout.
- [ ] If the globally-selected Home mode isn't offered by CHIK CHOW, the screen **auto-snaps** to a supported type (no dead end).

### 3c. Place orders (one per enabled type)
- [ ] **Delivery:** add items → checkout → `POST /api/v1/orders {orderType:"delivery", deliveryAddress, items}` → `201` status `created`. COD available.
- [ ] **Pickup** (if enabled): `orderType:"pickup"` → `201`; "Cash on Pickup" available; no delivery fee.
- [ ] **Dine-In:** via Dine-In tab → BookTableModal → `POST /api/v1/orders {orderType:"dine_in", partySize}` → status `table_requested`. After restaurant confirms, select food (`POST /api/v1/orders/:id/select-food`) and pay 50% deposit (`/pay-deposit`).
- [ ] **Instant Table** (quick_dine_in): select Instant Table → `POST /api/v1/orders {orderType:"quick_dine_in", items}` → routes to the table-number screen; mode pill reads **"Instant Table"** (not "Dine Now").
- [ ] Checkout "Change mode" picker shows **only supported** types.

### 3d. Negative / gating checks (NEW feature — must pass)
- [ ] With Pickup disabled on CHIK CHOW, a direct `POST /api/v1/orders {orderType:"pickup", ...}` returns **`400 "This restaurant does not offer this order type"`**.
- [ ] Disable Delivery on CHIK CHOW, then `POST /api/v1/orders/:id/reorder` on a past delivery order returns **`400 "This restaurant no longer offers delivery…"`**.
- [ ] Dine-In tab list **excludes** CHIK CHOW when its dine-in is disabled.
- [ ] Restaurant supporting none of delivery/pickup/instant (dine-in only) → OG menu shows the "Dine-in only / online ordering unavailable" state instead of a checkout dead-end.

### 3e. Other customer flows
- [ ] Apply coupon at checkout (valid → discount; invalid → rejected).
- [ ] Reorder a delivered order (delivery enabled) → new order created.
- [ ] Order tracking screen updates as status advances (polling).
- [ ] Cancel before acceptance works; cancel after `picked_up`/`out_for_delivery` is blocked.

---

## 4. Driver Agent — delivery lifecycle (critical path)

- [ ] Login as `driver`; complete/verify driver onboarding (`submitDriverOnboarding` → admin approval).
- [ ] `GET /api/v1/orders/available` lists the customer's accepted CHIK CHOW **delivery** order once it's `ready`.
- [ ] Accept it → assigned to driver.
- [ ] Advance status through the **full chain** (this is the FNF regression path fixed in `012`):
  - `PATCH /api/v1/orders/:id/status {status:"picked_up"}`
  - `{status:"out_for_delivery"}`  ← must succeed (no 400)
  - `{status:"delivered"}`
- [ ] On `delivered`: driver **earnings recorded** and customer **loyalty points** awarded.
- [ ] Live location events (`tracking:location` / `driver:location`) emit during the trip.

> If `out_for_delivery` returns a 400, migration `013`/`012` did not apply — check startup migrations.

---

## 5. Cross-App Consistency

- [ ] "Instant Table" appears everywhere (OG, KREW restaurant/admin, web) — **no "Dine Now"** remains.
- [ ] Order-type flags set in KREW are immediately reflected in OG discovery/menu and enforced by the backend.
- [ ] `node scripts/check-app-parity.js` passes structure/feature parity (known gaps: no Socket.IO live tracking yet, no in-app refund-request flow).

---

## Pass/Fail Summary Template

| Role | Area | Result | Notes |
|---|---|---|---|
| Restaurant | Onboard + menu | | |
| Restaurant | Order-type toggles + last-one guard | | |
| Super Admin | Approve CHIK CHOW | | |
| Customer | Discovery + per-restaurant selector | | |
| Customer | Place order (each enabled type) | | |
| Customer | Gating negatives (400s) | | |
| Driver | Full delivery lifecycle | | |
| Cross-app | Instant Table naming + flag consistency | | |
