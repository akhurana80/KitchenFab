# Pidge Integration Agent — OG / KREW (Delhi NCR 3PL delivery)

Expert implementation agent for integrating **Pidge** (third-party hyperlocal delivery, Delhi NCR) as a delivery provider for OG/KREW. Pidge dispatches a rider; OG/KREW stays the order-of-record and shows live tracking through its **own** Socket.IO channel.

**Invocation:** `/pidge-integration`  ·  **Run from:** your Mac, on the active feature branch.

> Broader multi-fleet context (Borzo overflow, own-fleet, zones, COD matrix) lives in `/delivery-integration-agent`. This agent is the **Pidge-only, code-grounded** slice.

---

## STEP 0 — Verify current state before writing anything
Run these and adapt to what you find (do NOT assume the plan is stale-free):
```
ls backend/src/services/pidge.service.ts            # expected: absent (build it)
ls backend/src/routes/delivery-webhooks.routes.ts   # expected: absent (build it)
grep -rl out_for_delivery database/migrations        # ALREADY DONE (012) — do NOT re-add the enum
grep -rin "delivery_provider\|delivery_fleet_type\|payment_method" database/migrations  # expected: none yet
```
Verified at authoring time: `out_for_delivery` enum **already exists** (migration 012); provider columns, the Pidge service, and the webhook route are **not built**. Reuse, don't duplicate.

## Prerequisites (confirm before coding)
- Pidge **B2B API credentials + sandbox** obtained. If not, STOP and tell the user — this gates testing.
- Env vars (add to `backend/.env.production`, leave blank in `.env.fnf`):
  `PIDGE_API_KEY`, `PIDGE_BASE_URL` (confirm with Pidge), `PIDGE_WEBHOOK_SECRET`.
- Work on the designated feature branch; typecheck (`tsc`) and commit per phase.

## Architecture / data flow
1. Restaurant marks order **`ready`** → backend calls `pidge.service.createPidgeDelivery()` (pickup = restaurant, drop = customer) → store `provider_task_id` + `provider_tracking_url` on the order.
2. Pidge calls our **webhook** on each event → map Pidge status → OG order status, and pipe the rider's lat/lng into the **existing** `emitDriverLocation(orderId, {lat,lng,...})` in `backend/src/realtime.ts`.
3. The customer's OG map already listens to `tracking:location` — so Pidge riders appear live with **no customer-app rework**.

---

## PHASE 1 — DB (≈0.5 day)
New migration `database/migrations/0XX_delivery_provider.up.sql`:
```sql
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS delivery_fleet_type text NOT NULL DEFAULT 'own_fleet'
  CHECK (delivery_fleet_type IN ('own_fleet','pidge','borzo','no_delivery'));
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS delivery_provider text CHECK (delivery_provider IN ('own_fleet','pidge','borzo')),
  ADD COLUMN IF NOT EXISTS provider_task_id text,
  ADD COLUMN IF NOT EXISTS provider_tracking_url text;
CREATE INDEX IF NOT EXISTS idx_orders_provider_task ON orders(provider_task_id);
```

## PHASE 2 — Pidge service (≈1–1.5 days) — `backend/src/services/pidge.service.ts` (NEW)
Functions (thin wrappers over Pidge's REST API; confirm exact endpoints/payloads from Pidge docs):
- `getQuote({pickup, drop})` → fare + serviceability (use at checkout, optional in MVP).
- `createPidgeDelivery({orderId, pickup{addr,lat,lng}, drop{...}, customer{name,phone}, orderValuePaise, isCod})` → `{ taskId, trackingUrl }`.
- `cancelPidgeDelivery(taskId)`.
- `getPidgeTaskStatus(taskId)` (reconciliation fallback for missed webhooks).
Read credentials from `config.pidge.*` (add a `pidge` block to `backend/src/config.ts`).

## PHASE 3 — Dispatch on "ready" (≈0.5–1 day) — `backend/src/routes/order.routes.ts`
- On the status transition to **`ready`** for a `delivery` order whose restaurant `delivery_fleet_type='pidge'`: call `createPidgeDelivery`, persist `delivery_provider='pidge'`, `provider_task_id`, `provider_tracking_url`. (Dispatch at **ready**, never at order creation.)
- Keep own-fleet path unchanged. Ensure Pidge orders do **not** surface in `GET /orders/available` (the Krew driver pool) — filter by `delivery_provider IS NULL OR 'own_fleet'`.

## PHASE 4 — Webhook (≈1–1.5 days) — `backend/src/routes/delivery-webhooks.routes.ts` (NEW)
`POST /api/v1/webhooks/pidge`:
- **Validate the Pidge signature header** against `PIDGE_WEBHOOK_SECRET`; reject unsigned with 401.
- Find the order by `provider_task_id`. Map events → statuses (confirm Pidge's exact event names):
  | Pidge event | OG action |
  |---|---|
  | rider assigned | store rider name/phone; push to customer |
  | picked up | status → `picked_up` |
  | en route | status → `out_for_delivery` |
  | location update | `emitDriverLocation(orderId, {lat,lng,heading,speed})` |
  | delivered | status → `delivered`; trigger earnings/loyalty as the own-fleet path does |
  | failed/cancelled | alert ops; mark for re-dispatch |
- Make it **idempotent** (same event delivered twice must not double-apply).
- Register the route in `server.ts` (`registerRoutes`).

## PHASE 5 — Surfacing (≈1 day)
- **OG customer** (`apps/mobile-customer`): tracking already works via `tracking:location`. Add only: if `provider_tracking_url` present, an optional "Track on Pidge" link; show "Delivered by OG fleet" label. Filter `cod` out of payment options for Pidge restaurants in `CheckoutScreen.tsx`.
- **KREW** (`apps/web-krew` and/or `apps/mobile-react`): restaurant + Fleet admin show "Pidge — rider assigned" + rider contact; add the `delivery_fleet_type` selector on the restaurant profile.

## Hardening (production, ≈3–5 days)
Serviceability/quote gate at checkout · cancellation→refund flow · retry/backoff on Pidge API + a reconciliation cron using `getPidgeTaskStatus` for missed webhooks · structured logging/alerts on `failed` · COD settlement terms (confirm Pidge contract).

---

## Acceptance test (sandbox, end-to-end)
1. Pidge restaurant, online-pay order → restaurant marks **ready** → Pidge task created, `provider_task_id` stored.
2. Drive the Pidge sandbox through assigned → picked_up → en_route → delivered; assert each webhook flips the OG status and the **customer map shows the rider moving** via `tracking:location`.
3. Delivered → earnings/loyalty fire; cancel path → refund/re-dispatch.
4. Unsigned webhook → 401. Duplicate webhook → no double effect.
5. Own-fleet and pickup/dine-in orders are **unaffected**.

## Working rules
- Confirm Pidge credentials exist before Phase 2; if absent, build Phases 1–4 against the documented contract but STOP at live testing.
- One phase per commit; `tsc` clean before each commit; push to the feature branch.
- Ask the user which phase to start. Default order: 1 → 2 → 3 → 4 → 5 → hardening.
