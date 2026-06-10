# Delivery Integration Agent — Pidge, Borzo & Own Fleet

## Purpose

Complete implementation spec for the multi-fleet delivery system. Covers the dedicated FNF driver model (launch), Pidge API integration (primary third-party), and Borzo integration (overflow/backup). Also includes the critical `out_for_delivery` bug fix that blocks FNF launch.

**Invocation:** `/delivery-integration-agent`

**Working branch:** `claude/start-session-PQbrt` (or active session branch)

---

## Competitive Context

Rapido launched **Ownly** (Bengaluru, March 2026) — zero commission, flat ₹30 delivery fee, 4M driver network. They are now a **direct competitor**, NOT an integration option. Pidge (Delhi NCR native) and Borzo (20+ cities) are the right third-party partners. Shadowfax is enterprise-grade for when daily volumes exceed 500 orders.

---

## Current State — What's Built

- Driver accept/pickup/deliver flow: `backend/src/routes/order.routes.ts:558`
- Real-time GPS via Socket.IO: `backend/src/realtime.ts`
- Push notifications to drivers: `backend/src/services/push.service.ts`
- ETA calculation: `backend/src/routes/tracking.routes.ts`
- Driver earnings on delivery: `order.routes.ts:1202`
- Driver KYC + admin approval: `backend/src/routes/driver-onboarding.routes.ts`
- Zones table exists but unused: `database/schema.sql:344`

---

## PHASE 0 — Critical Bug Fix (Do This First, Unblocks FNF)

### The Bug

Driver app has 4-step progress: `Accepted → Picked Up → En Route → Delivered`

When driver taps "En Route" it calls:
```typescript
// apps/mobile-react/src/screens/driver/OrdersScreen.tsx:222
await api.updateOrderStatus(token, activeOrder.id, "out_for_delivery");
```

Backend enum at `database/schema.sql:12` does NOT include `out_for_delivery`. Result: **400 error, driver cannot mark any order delivered, every delivery is permanently stuck**.

### Fix

**Migration file:** `database/migrations/XXX_add_out_for_delivery_status.up.sql`
```sql
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'out_for_delivery' AFTER 'picked_up';
```

**Backend route update:** `backend/src/routes/order.routes.ts` — find the status PATCH validation (around line 662) and add `out_for_delivery` to the accepted values:
```typescript
status: z.enum(["accepted", "preparing", "ready", "picked_up", "out_for_delivery", "delivered", "cancelled"])
```

**Verify fix:** Run through full driver flow: accept → picked_up → out_for_delivery → delivered. Confirm earnings are recorded on delivered.

---

## PHASE 1 — Database Changes

### 1a. Extend restaurants table

```sql
-- Migration: add_delivery_fleet_type_to_restaurants
ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS delivery_fleet_type text NOT NULL DEFAULT 'own_fleet'
    CHECK (delivery_fleet_type IN ('own_fleet', 'pidge', 'borzo', 'no_delivery'));
```

### 1b. Extend orders table

```sql
-- Migration: add_delivery_provider_fields_to_orders
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS payment_method text
    CHECK (payment_method IN ('cod', 'cop', 'coc', 'phonepe', 'paytm', 'razorpay')),
  ADD COLUMN IF NOT EXISTS delivery_provider text
    CHECK (delivery_provider IN ('own_fleet', 'pidge', 'borzo')),
  ADD COLUMN IF NOT EXISTS provider_task_id text,
  ADD COLUMN IF NOT EXISTS provider_tracking_url text;
```

### 1c. Extend users table (driver type)

```sql
-- Migration: add_driver_type_to_users
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS driver_type text
    CHECK (driver_type IN ('platform_driver', 'restaurant_driver')),
  ADD COLUMN IF NOT EXISTS employer_restaurant_id uuid REFERENCES restaurants(id) ON DELETE SET NULL;
```

---

## PHASE 2 — Backend Services

### 2a. `backend/src/services/pidge.service.ts` (NEW FILE)

```typescript
import { config } from "../config";

interface PidgeTask {
  taskId: string;
  trackingUrl?: string;
  estimatedPickupTime?: string;
}

export async function createPidgeDelivery(params: {
  orderId: string;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  dropAddress: string;
  dropLat: number;
  dropLng: number;
  customerName: string;
  customerPhone: string;
  orderValuePaise: number;
  isCod: boolean;
}): Promise<PidgeTask> {
  // POST to Pidge API
  // Store task ID on order
  // Return tracking details
  // Docs: contact Pidge at pidge.in for B2B API credentials
}

export async function cancelPidgeDelivery(taskId: string): Promise<void> {
  // DELETE /tasks/:taskId
}

export async function getPidgeTaskStatus(taskId: string): Promise<string> {
  // GET /tasks/:taskId/status
}
```

### 2b. `backend/src/services/borzo.service.ts` (NEW FILE)

```typescript
// Borzo (formerly Wefast) B2B API
// Docs: borzodelivery.com/in/api-integration
// Use as overflow when Pidge capacity is full or area not covered

interface BorzoTask {
  orderId: string; // Borzo's internal order ID
  trackingUrl?: string;
}

export async function createBorzoDelivery(params: {
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  dropAddress: string;
  dropLat: number;
  dropLng: number;
  customerPhone: string;
  orderValuePaise: number;
  codAmountPaise?: number; // non-zero if COD
}): Promise<BorzoTask> {
  // POST to Borzo API
}
```

### 2c. `backend/src/routes/delivery-webhooks.routes.ts` (NEW FILE)

This is the endpoint Pidge/Borzo call when driver status changes:

```typescript
// POST /api/v1/webhooks/pidge
// POST /api/v1/webhooks/borzo

// Pidge webhook payload maps to our statuses:
// driver_assigned  → find order by provider_task_id → emit push to customer
// pickup_complete  → update status to 'picked_up'
// en_route         → update status to 'out_for_delivery'
// delivered        → update status to 'delivered', trigger earnings, loyalty points
// failed           → alert ops team, trigger replacement logic

// After each status update, call emitDriverLocation() with provider coordinates
// so customer tracking screen sees live updates via existing Socket.IO events
```

**Security:** Validate webhook signature header from Pidge/Borzo before processing. Reject unsigned webhooks with 401.

### 2d. Update `backend/src/routes/order.routes.ts`

In the `POST /` order creation handler, after inserting the order:

```typescript
const restaurant = await db.query(
  'SELECT delivery_fleet_type FROM restaurants WHERE id = $1',
  [restaurantId]
);
const fleetType = restaurant.rows[0]?.delivery_fleet_type;

if (orderType === 'delivery') {
  if (fleetType === 'pidge') {
    // Validate: payment_method cannot be 'cod' (Pidge handles COD separately)
    // Call pidge.service.createPidgeDelivery() when order status = 'ready'
    await db.query(
      'UPDATE orders SET delivery_provider = $1 WHERE id = $2',
      ['pidge', orderId]
    );
  } else if (fleetType === 'borzo') {
    await db.query(
      'UPDATE orders SET delivery_provider = $1 WHERE id = $2',
      ['borzo', orderId]
    );
  }
  // own_fleet: existing driver notification flow, no change
}
```

**Dispatch trigger:** When order status changes to `ready` (restaurant marks order ready), check `delivery_provider` and call the relevant API. Do NOT dispatch at order creation — wait for restaurant to confirm food is ready.

### 2e. Update available orders for driver pool separation

In `GET /api/v1/orders/available` (`order.routes.ts:304`):

```typescript
// Add to WHERE clause:
// - platform drivers: only see orders from restaurants with delivery_fleet_type = 'own_fleet'
// - restaurant drivers: only see orders from their employer_restaurant_id
// - Pidge/Borzo orders: never appear in Krew driver list (handled externally)

const driverType = req.user.driver_type;
const employerRestaurantId = req.user.employer_restaurant_id;

let fleetFilter = '';
if (driverType === 'restaurant_driver') {
  fleetFilter = `AND r.id = '${employerRestaurantId}'`;
} else {
  // platform_driver: only own_fleet restaurants
  fleetFilter = `AND r.delivery_fleet_type = 'own_fleet'`;
}
```

---

## PHASE 3 — Restaurant Onboarding Update

### KREW App (`apps/mobile-react/src/screens/restaurant/`)

Add delivery fleet type selection during onboarding. Single question, 3 options:

```
"How will you handle delivery?"

○ My restaurant has own delivery staff
  (Cash on delivery available. Your staff handles all deliveries.)

○ Use OG delivery fleet (Pidge/Borzo)
  (Online payment only. We assign a delivery partner when order is ready.)

○ We don't offer delivery
  (Pickup and dine-in only. Delivery option hidden from customers.)
```

Store as `delivery_fleet_type` on PATCH restaurant profile.

### Web KREW (`apps/web-krew/src/screens/restaurant/ProfileScreen.tsx`)

Add same selection as a settings card. Restaurant can change this only by contacting support (prevent mid-operation changes).

---

## PHASE 4 — OG Customer App Changes (React Native)

### Payment method filtering by fleet type

In checkout screen (`apps/mobile-customer/src/screens/customer/CheckoutScreen.tsx`), before rendering payment options:

```dart
// Fetch restaurant's delivery_fleet_type from restaurant details API
// If fleet_type == 'pidge' or 'borzo': remove 'cod' from payment options
// If fleet_type == 'own_fleet': keep 'cod' available
// Show info label: "Delivered by [Restaurant Name]" or "Delivered by OG Fleet"
```

### Tracking screen

The existing tracking screen already listens to `tracking:location` Socket.IO events. No change needed — Pidge/Borzo coordinates are piped through the same event from the webhook handler.

Add: if `provider_tracking_url` is set on the order, show a "Track on Pidge" button as an alternative that opens an in-app webview.

---

## PHASE 5 — Driver Online/Offline Toggle (Post-FNF Sprint 1)

Currently drivers are always "online" — system assigns to them even when they're not working.

Add to KREW driver app:
- "Go Online / Go Offline" prominent toggle on main screen
- Add `is_online boolean default false` to users table
- Available orders query filters: `u.is_online = true`
- Auto-offline after 30 minutes of no GPS ping

---

## PHASE 6 — Zone-Based Routing (Sprint 2)

The `zones` table already exists (`database/schema.sql:344`) with `radius_km` and `sla_minutes` but is unused.

Wire it up:
- Assign restaurants to zones during onboarding
- When dispatching Pidge/Borzo, pass zone SLA as expected delivery time
- For own fleet, filter available orders to drivers within the zone radius
- Show zone-aware ETA to customer instead of static 45-min estimate

---

## COD Rules Summary

| Fleet Type | COD Allowed | Cash Flow |
|---|---|---|
| `own_fleet` | Yes | Customer → Restaurant's driver → Restaurant |
| `pidge` | Confirm with Pidge B2B contract | Pidge settles periodically |
| `borzo` | Yes (Borzo supports COD) | Borzo settles weekly |
| `no_delivery` | N/A | N/A |

---

## Pre-Go-Live Checklist

- [ ] Phase 0 bug fix deployed and tested (out_for_delivery status)
- [ ] All FNF restaurants set to `delivery_fleet_type = 'own_fleet'`
- [ ] All FNF drivers registered as `driver_type = 'platform_driver'` or `restaurant_driver`
- [ ] Pidge B2B API credentials obtained and stored in env vars: `PIDGE_API_KEY`, `PIDGE_BASE_URL`
- [ ] Borzo API credentials: `BORZO_API_KEY`, `BORZO_BASE_URL`
- [ ] Webhook endpoints registered with Pidge and Borzo in their dashboards
- [ ] Webhook signature validation tested
- [ ] COD settlement terms agreed with Borzo in writing
- [ ] Full order lifecycle tested end-to-end for each fleet type

---

## Environment Variables Needed

```
PIDGE_API_KEY=
PIDGE_BASE_URL=https://api.pidge.in/v1    # confirm with Pidge
PIDGE_WEBHOOK_SECRET=

BORZO_API_KEY=
BORZO_BASE_URL=https://api.borzodelivery.com/in  # confirm with Borzo
BORZO_WEBHOOK_SECRET=
```

---

## Implementation Order (ask user which phase to start)

1. **Phase 0** — Fix `out_for_delivery` bug (30 mins, unblocks FNF)
2. **Phase 1** — DB migrations (1 hour)
3. **Phase 2** — Backend services + webhook handler (1 day)
4. **Phase 3** — Restaurant onboarding fleet selection (2-3 hours)
5. **Phase 4** — Checkout COD filter + tracking update (2-3 hours)
6. **Phase 5** — Driver online/offline toggle (Sprint 1 post-FNF)
7. **Phase 6** — Zone-based routing (Sprint 2)

---

## Git Conventions

- Branch: `claude/start-session-PQbrt` (or active session branch)
- Commit signing: `git -c gpg.format=ssh -c commit.gpgsign=false commit`
- Footer: `https://claude.ai/code/session_015YZrgkmRD4Kzqs7NFcbM5B`
- Push: `git push -u origin <branch-name>`
