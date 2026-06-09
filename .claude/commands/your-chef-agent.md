# Your Chef / Personal Chef Feature Agent

## Purpose

This skill file contains the complete strategic plan and implementation specification for the "Your Chef" feature in the OG customer app. When the user says which features to implement, use this document as the source of truth.

**Invocation:** `/your-chef-agent`

**Working branch:** `claude/start-session-PQbrt` (or active session branch)

---

## Strategic Context

### Why "Your Chef" Fits OG

OG already has 4 order types: **Delivery**, **Pickup**, **Dine-In**, **Instant Table**. "Your Chef" becomes the 5th. It does NOT kill Dine-In — they serve opposite occasions:

| Occasion | Order Type |
|---|---|
| Couple goes out for anniversary | Dine-In |
| Quick meal without cooking | Delivery / Pickup |
| Fast casual sit-down | Instant Table |
| Host a gathering at home (6–30 guests) | **Your Chef** |

"Your Chef" targets the host-at-home occasion that no other order type covers.

### Market Gap (India, 2024)

- **COOX** — largest player, only ₹3.82Cr revenue after 7 years, raised $138K. Unorganised, no quality control.
- **ChefKart** — subscription home chef, not party/event model
- **BookMyChef** — raised $243K, event-focused but no multi-cuisine quality standard
- **Take a Chef** — international premium player, not India-focused

**Key gap:** No platform standardises the "chef brings own utensils, cooks on-site 2–3 hours, cleans up after" model with verified quality control.

### Investor Positioning

When investors ask "why so many options?": **One platform, zero fragmentation.** Each order type reuses the same infrastructure (booking system, loyalty, payments, push notifications, tracking). Your Chef adds the smallest marginal infra cost because 80% of it is already built for Dine-In.

---

## Business Model

| Revenue Stream | Details |
|---|---|
| Platform commission | 20% of each booking |
| Ingredient procurement markup | 10–15% if OG sources ingredients |
| Priority listing fee | ₹199/month for chefs to appear first |
| Subscription packages | Monthly/festive/corporate bundles |

**Chef pricing tiers:**

| Tier | Price Range | Profile |
|---|---|---|
| Home Cook | ₹1,500–3,000 | Homestyle, regional cuisine, 4.0★+ |
| Pro Chef | ₹3,000–6,000 | Trained, multi-cuisine, FSSAI certified |
| Elite | ₹6,000–10,000 | Ex-hotel chef, premium events, signature menus |

**Deposit model:** 50% deposit at booking (reuse existing Dine-In deposit flow), 50% on completion.

**Launch strategy:** Start with 20–30 verified chefs in one city. Do NOT expand before quality is proven.

---

## Core Features (MVP)

### Customer Side (OG Customer App — React Native)

1. **"Your Chef" tab** — 5th order type on home screen, distinct icon
2. **Menu-first booking flow:**
   - Browse chef profiles → select cuisine/specialty
   - Choose menu items from chef's menu card
   - Set party size (6–30 guests)
   - Pick date + time slot (minimum 48-hour advance booking — NO same-day)
   - Select utensils needed (checklist: pots, pans, serving dishes, cutlery)
   - Confirm cooking duration (2–3 hours)
   - Pay 50% deposit
3. **Chef profile card:** Photo, tier badge, cuisine specialties, rating, review count, price range, FSSAI badge, police verification badge
4. **Real-time chef arrival tracking** (reuse delivery tracking map)
5. **Cleanup confirmation screen** — chef marks "cleanup done", customer confirms
6. **Loyalty points** — earn points on Your Chef bookings (same loyalty system)
7. **Post-booking review** — star rating + tags (punctual, clean, tasty, professional)

### Chef Side (KREW App — React Native Expo)

1. **Chef profile setup:** Bio, cuisine types, photos, price tier, availability calendar
2. **Booking notification:** Accept/decline new bookings within 2 hours
3. **Job checklist:** Menu items, utensil list, party size, address, arrival time
4. **Earnings dashboard:** Completed jobs, pending payouts, monthly summary
5. **Cleanup checklist:** Mark each cleanup task done before customer confirmation

---

## Premium Features (Post-MVP, implement when user says "add premium")

### Tier 1 — Add-On Services
- **Bartender add-on:** Book a bartender alongside chef (+₹800–1,500)
- **Wait staff add-on:** 1–2 servers for formal gatherings
- **Dessert chef add-on:** Separate specialist for sweets/cakes
- **Table decorator add-on:** Basic décor setup (flowers, candles)

### Tier 2 — Menu Intelligence
- **Regional specialists:** Filter chefs by specific regional cuisine (Chettinad, Kashmiri, Rajasthani, etc.)
- **Diet-specific menus:** Jain, vegan, keto, diabetic-friendly pre-built menus
- **Menu lock:** Customer locks menu 24 hours before; no changes after

### Tier 3 — Live Experience
- **Cooking station mode:** Chef streams a short "cooking live" clip during the event (opt-in)
- **Recipe cards:** Chef provides printed/digital recipe cards for 1–2 dishes
- **Event food photos:** Chef takes 3–5 styled food photos for customer (opt-in)

### Tier 4 — Chef Tiers (already in MVP but expandable)
- Add "Michelin-trained" badge for chefs with verifiable hotel experience
- Add "Speciality event" tag: wedding pre-party, baby shower, corporate lunch

### Tier 5 — Trust & Safety
- **Kitchen inspection check:** OG team visits chef's home kitchen before listing (Elite tier)
- **Guaranteed replacement:** If chef cancels within 12 hours, OG guarantees replacement or full refund
- **Identity verification badge:** Aadhaar-linked verification displayed on profile

### Tier 6 — Subscription & Repeat
- **Monthly subscription:** ₹999/month for 2 home chef sessions (Home Cook tier only)
- **Corporate lunch package:** Weekly chef for office events (B2B)
- **Festive packages:** Pre-built menus for Diwali, Eid, Christmas — bookable 2 weeks ahead

---

## Chef Verification Requirements

All chefs must pass before listing:

| Check | Required For |
|---|---|
| Aadhaar identity verification | All tiers |
| Police character verification | All tiers |
| FSSAI food safety certificate | Pro Chef + Elite |
| OG skills test (cook 3 dishes, rated by OG reviewer) | All tiers |
| Minimum 4.0★ after first 5 bookings to stay listed | All tiers |
| Home kitchen inspection | Elite tier only |

**What NOT to do:**
- Do NOT employ chefs (keep them independent contractors — no PF/ESI liability)
- Do NOT allow same-day bookings (quality collapses without prep time)
- Do NOT expand to second city before first city hits 4.5★ average across 100 bookings

---

## Infrastructure Reuse (Technical)

This is why Your Chef has low marginal cost — reuse from existing systems:

| Needed Feature | Reuse From |
|---|---|
| 50% deposit at booking | `backend/` — Dine-In deposit flow |
| Booking management | `backend/` — existing order/booking tables, add `order_type = 'chef'` |
| Real-time chef location tracking | `backend/` — Socket.IO delivery tracking |
| Push notifications (booking confirmed, chef en route, cleanup done) | `backend/` — existing notification service |
| Loyalty points earn/burn | `backend/` — loyalty system, add chef booking as earn event |
| Party size field | `backend/` — already exists for Dine-In |
| Review and rating system | `backend/` — existing review model |
| Payment + refund | `backend/` — existing payment gateway |

**New tables needed:**
- `chef_profiles` — chef bio, tier, cuisines, pricing, verification status
- `chef_availability` — calendar slots per chef
- `chef_utensils` — standard utensil checklist items
- `chef_bookings` — booking record linking customer, chef, menu, slot, party size
- `chef_menu_items` — each chef's offered dishes with price

**New API routes needed:**
- `GET /chefs` — list chefs with filters (cuisine, tier, date, party size)
- `GET /chefs/:id` — chef profile + menu
- `POST /chef-bookings` — create booking + charge deposit
- `PATCH /chef-bookings/:id/accept` — chef accepts
- `PATCH /chef-bookings/:id/cleanup-done` — chef marks cleanup complete
- `PATCH /chef-bookings/:id/confirm` — customer confirms completion + triggers final payment

---

## Implementation Order (when user says "start building")

Ask the user which phase to implement:

**Phase 1 — Backend foundation**
- DB schema: `chef_profiles`, `chef_availability`, `chef_bookings`, `chef_menu_items`, `chef_utensils`
- API routes: list, profile, create booking, accept, cleanup, confirm
- Seed 5 test chef profiles

**Phase 2 — OG Customer App (React Native) customer flow**
- Your Chef tab on home screen
- Chef browse + filter screen
- Chef profile + menu screen
- Booking flow: menu select → party size → date/time → utensils → deposit
- Arrival tracking screen (reuse delivery map)
- Cleanup confirmation screen
- Review screen

**Phase 3 — KREW App (React Native) chef flow**
- Chef profile setup screens
- Booking notification + accept/decline
- Job detail + checklist
- Cleanup checklist
- Earnings dashboard

**Phase 4 — Premium features**
- Add-on services (bartender, wait staff, dessert, decorator)
- Subscription packages
- Menu Intelligence filters
- Corporate lunch B2B flow

---

## Key Business Rules to Enforce in Code

1. Minimum booking lead time: **48 hours** — reject bookings with `booking_date < NOW() + 48h`
2. Party size range: **6–30 guests** — validate on both client and server
3. Deposit: exactly **50% of total** — computed server-side, not client-side
4. Chef acceptance window: **2 hours** after booking — auto-decline + refund if no response
5. Menu lock: **24 hours before booking** — no item changes after this point
6. Chef cancellation: **<12 hours** before booking → full refund to customer, penalty flag on chef account
7. Minimum rating to stay listed: **4.0★** — auto-suspend chefs below threshold after 10+ ratings
8. Cleanup confirmation window: customer has **1 hour** after chef marks cleanup done to confirm or raise dispute

---

## Files to Create/Modify

### Backend (`backend/`)
- `prisma/migrations/` — new migration for chef tables
- `src/routes/chefs.ts` — chef listing + profile endpoints
- `src/routes/chef-bookings.ts` — booking lifecycle endpoints
- `src/services/chef-booking.service.ts` — business logic + validation
- `src/services/chef-notification.service.ts` — push notifications for chef events

### OG Customer App (React Native) (`apps/mobile-customer/src/`)
- `screens/customer/your-chef/` — new directory
  - `ChefListScreen.tsx`
  - `ChefProfileScreen.tsx`
  - `ChefBookingFlowScreen.tsx`
  - `ChefTrackingScreen.tsx`
  - `ChefCleanupScreen.tsx`
  - `ChefReviewScreen.tsx`
- `types/chef.ts`
- `types/chef-booking.ts`
- `api/chef.ts`

### KREW App (`apps/mobile-react/`)
- `src/screens/chef/` — new directory
  - `ChefProfileSetup.tsx`
  - `ChefBookingNotification.tsx`
  - `ChefJobDetail.tsx`
  - `ChefCleanupChecklist.tsx`
  - `ChefEarnings.tsx`

### Database Seeds
- `scripts/seed-test-chefs.sql` — 5 test chef profiles (Home Cook x2, Pro Chef x2, Elite x1)

---

## How to Use This Skill

When the user says they are ready and specifies which features to build, ask:

1. **Which phase?** (Phase 1 Backend / Phase 2 OG App / Phase 3 KREW App / Phase 4 Premium)
2. **Which specific features within that phase?** (e.g. "just the chef browse + profile screens first")
3. **Any changes to the business rules above?** (e.g. different lead time, different party size range)

Then implement exactly what the user specifies using this document as the spec. Do not implement features the user hasn't approved.

Always follow git conventions from this session:
- Branch: `claude/start-session-PQbrt` (or active session branch)
- Commit signing: `git -c gpg.format=ssh -c commit.gpgsign=false commit`
- Commit message footer: `https://claude.ai/code/session_015YZrgkmRD4Kzqs7NFcbM5B`
- Push: `git push -u origin <branch-name>`
