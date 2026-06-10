# Offers & Promotions Feature Agent

## Purpose

Complete implementation spec for the OG/Krew offers and promotions system. The current system is placeholder-only (platform-wide coupon codes, no restaurant link, no caps, no funding source). This agent builds the real system.

**Invocation:** `/offers-agent`

**Working branch:** `claude/start-session-PQbrt` (or active session branch)

---

## Business Context & Constraints

- **Self-funded pilot launch** — 6-month pilot, minimum budget, zero cash burn goal
- **Primary model:** Restaurant-funded offers (restaurant absorbs discount from their margin)
- **Platform-funded:** ONE first-order offer with a hard total cap (e.g. 200 redemptions × ₹50 = ₹10,000 max exposure)
- **Never:** Ongoing platform-funded discounts, uncapped offers, discounts without per-user or total limit

### Operating Policy During Pilot

| Type | Who Pays | Usage During Pilot |
|---|---|---|
| Restaurant launch offer | Restaurant | Default — every onboarded restaurant commits to one |
| First-order discount | Platform (OG) | ONE offer, hard cap on total uses = budget ceiling |
| Ongoing weekend/type discounts | Platform | NEVER during pilot |

### Why Restaurant-Funded Works

Restaurants already spend on Google/Instagram ads. A launch offer on OG gives them new customers at lower cost than paid ads. This is how Zomato Gold worked — restaurants paid in kind, Zomato spent ₹0.

---

## What Currently Exists (Do NOT rebuild, extend only)

**`database/schema.sql`** — `offers` table (lines 366–378):
```sql
create table if not exists offers (
  id uuid primary key default uuid_generate_v4(),
  code text not null unique,
  title text not null,
  description text,
  discount_type text not null check (discount_type in ('flat', 'percent')),
  discount_value integer not null,
  min_order_paise integer not null default 0,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
```

**`backend/src/routes/marketplace.routes.ts`:**
- `GET /api/v1/marketplace/offers` — all authenticated users, returns active offers
- `POST /api/v1/marketplace/offers` — admin/super_admin only, creates offer

**`backend/src/routes/order.routes.ts`** — `priceOrder()` applies coupon at checkout for all order types (delivery, pickup, dine_in, quick_dine_in)

**Frontend:**
- `apps/mobile-customer/src/` — offer carousel banners + modal + checkout coupon input (customer OG app)
- `apps/web-krew/src/screens/admin/OperationsScreen.tsx` — offers table (read-only display)
- `apps/angular-ui/src/pages/admin/operations.page.ts` — offers create form (flat discount only, no caps)

---

## What to Build (Full Spec)

### 1. Database — Extend `offers` Table

Add these columns via migration (do NOT drop/recreate):

```sql
alter table offers
  add column funded_by text not null default 'platform'
    check (funded_by in ('platform', 'restaurant')),
  add column restaurant_id uuid references restaurants(id) on delete set null,
  add column max_uses_per_user integer,           -- null = unlimited
  add column max_total_uses integer,              -- null = unlimited
  add column total_redeemed integer not null default 0,
  add column applicable_order_types text[],       -- null = all types, e.g. '{delivery,pickup}'
  add column status text not null default 'active'
    check (status in ('pending_approval', 'active', 'rejected', 'expired'));
```

Update `is_active` to use `status` field going forward (keep `is_active` for backward compat, sync via trigger or application logic).

New index:
```sql
create index offers_restaurant_idx on offers (restaurant_id, status);
```

### 2. New Table — `offer_redemptions` (track per-user usage)

```sql
create table if not exists offer_redemptions (
  id uuid primary key default uuid_generate_v4(),
  offer_id uuid not null references offers(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  unique(offer_id, order_id)
);
create index offer_redemptions_user_idx on offer_redemptions (offer_id, user_id);
```

### 3. Backend — Update `priceOrder()` in `order.routes.ts`

Add these validations when applying a coupon:

```typescript
// 1. Check max_uses_per_user
if (offer.max_uses_per_user) {
  const userUses = await db.query(
    'select count(*) from offer_redemptions where offer_id=$1 and user_id=$2',
    [offer.id, userId]
  );
  if (parseInt(userUses.rows[0].count) >= offer.max_uses_per_user) {
    throw new Error('You have already used this offer the maximum number of times');
  }
}

// 2. Check max_total_uses
if (offer.max_total_uses && offer.total_redeemed >= offer.max_total_uses) {
  throw new Error('This offer has reached its maximum redemptions');
}

// 3. Check applicable_order_types
if (offer.applicable_order_types && offer.applicable_order_types.length > 0) {
  if (!offer.applicable_order_types.includes(orderType)) {
    throw new Error(`This offer is not valid for ${orderType} orders`);
  }
}

// 4. Check restaurant_id (if offer is restaurant-specific)
if (offer.restaurant_id && offer.restaurant_id !== restaurantId) {
  throw new Error('This offer is not valid for this restaurant');
}
```

After successful order creation, record redemption:
```typescript
await db.query(
  'insert into offer_redemptions (offer_id, user_id, order_id) values ($1, $2, $3)',
  [offer.id, userId, orderId]
);
await db.query(
  'update offers set total_redeemed = total_redeemed + 1 where id = $1',
  [offer.id]
);
```

### 4. Backend — New Routes

#### Restaurant creates offer (KREW app)
```
POST /api/v1/restaurant/offers
Auth: restaurant role
Body: { code, title, description, discountType, discountValue, minOrderPaise, maxUsesPerUser, maxTotalUses, applicableOrderTypes, startsAt, endsAt }
Sets: funded_by='restaurant', restaurant_id=caller's restaurant, status='pending_approval'
```

#### Admin approves/rejects restaurant offer
```
PATCH /api/v1/admin/offers/:id/approve
PATCH /api/v1/admin/offers/:id/reject
Auth: admin / super_admin
Sets: status='active' or status='rejected'
```

#### List offers with filters (admin)
```
GET /api/v1/admin/offers?funded_by=restaurant&status=pending_approval
Auth: admin / super_admin
```

#### Restaurant views own offers
```
GET /api/v1/restaurant/offers
Auth: restaurant role
Returns: all offers for this restaurant_id
```

### 5. KREW App — Restaurant Offer Management (React Native Expo)

New screens in `apps/mobile-react/src/screens/restaurant/`:

- **`RestaurantOffersScreen.tsx`** — list restaurant's own offers, status badges (pending/active/rejected)
- **`CreateOfferScreen.tsx`** — form to create offer:
  - Offer code (auto-uppercase)
  - Title + description
  - Discount type: Flat ₹ / Percent %
  - Discount value
  - Min order amount (₹)
  - Max uses per customer (default 1)
  - Max total redemptions
  - Order types: checkboxes for Delivery / Pickup / Dine-In / Instant Table
  - Start date / End date
  - Submit → status = pending_approval

### 6. Web Admin — Offer Approval Queue (apps/web-krew)

Add to `OperationsScreen.tsx`:
- **Pending Approval tab** — list restaurant offers awaiting approval
  - Show: restaurant name, offer code, discount, order types, date range, max uses
  - Actions: Approve / Reject buttons
- **All Offers tab** — existing table, enhanced with: funded_by badge, restaurant name, total_redeemed / max_total_uses counter, status badge
- **Create Platform Offer** — form with all fields including max_total_uses (required for platform offers)

### 7. OG Customer App (React Native) — Offer Display Enhancement

In `apps/mobile-customer/src/`:
- Filter carousel to show: (a) platform-wide offers, (b) offers matching selected restaurant
- Show "Restaurant Offer" vs "OG Offer" badge on banner
- Show "X remaining" if max_total_uses set and remaining < 20
- Show order type restriction tag: "Valid on Delivery only"

---

## Implementation Order (ask user which phase)

**Phase 1 — Database + Backend validation**
- Migration to add columns to `offers` table
- Create `offer_redemptions` table
- Update `priceOrder()` with all new validations
- New admin approve/reject routes

**Phase 2 — Restaurant offer creation (KREW app)**
- `RestaurantOffersScreen.tsx`
- `CreateOfferScreen.tsx`
- `POST /api/v1/restaurant/offers` route

**Phase 3 — Admin approval UI (Web Krew)**
- Pending approval tab
- Enhanced all-offers table
- Platform offer creation form with cap fields

**Phase 4 — Customer-facing enhancements (OG Customer App)**
- Restaurant-specific offer filtering on carousel
- Order type restriction display
- Remaining uses display

---

## Pilot Launch Checklist

Before going live, set up these offers manually via admin panel:

- [ ] One platform first-order offer: `WELCOME50`, ₹50 flat, max_uses_per_user=1, max_total_uses=200, all order types
- [ ] One restaurant launch offer per onboarded restaurant: negotiated with each restaurant during onboarding
- [ ] Verify `total_redeemed` counter increments correctly on test orders
- [ ] Verify user gets blocked on second use of `WELCOME50`
- [ ] Verify restaurant offer only works at that restaurant

---

## Key Business Rules to Enforce in Code

1. Restaurant offers: status must be `active` (admin-approved) before customer can redeem
2. Platform offers: `max_total_uses` is REQUIRED (never null for platform-funded offers) — enforce in POST validation
3. `max_uses_per_user` defaults to 1 for first-order type offers — enforce in form default
4. `total_redeemed` increment must be atomic (use DB transaction with order creation)
5. Reject restaurant offer if code already exists globally (codes are unique across platform)
6. Restaurant can only see/edit their own offers — never other restaurants' offers

---

## Git Conventions

- Branch: `claude/start-session-PQbrt` (or active session branch)
- Commit signing: `git -c gpg.format=ssh -c commit.gpgsign=false commit`
- Commit message footer: `https://claude.ai/code/session_015YZrgkmRD4Kzqs7NFcbM5B`
- Push: `git push -u origin <branch-name>`
