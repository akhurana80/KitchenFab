# GST Engine — Implementation Plan

> Build-from-this spec for making OG/KREW GST-correct as an e-commerce operator (ECO).
> **Config-gated and FNF-safe:** with no real GSTIN configured (the pilot), the app collects
> **no formal GST and issues no tax invoice** — so nothing legally problematic ships during FNF.
> Flip it on by setting a real GSTIN once registered. **All rates live in config so the CA's
> confirmed numbers drop in without code changes.** Not legal advice — confirm rates, the
> dine-in 9(5) treatment, and delivery-fee GST with a CA before switching on.

## Principles
1. **Single source of truth:** one `priceOrder()` computes every line; payouts and invoices read from the stored breakdown, never recompute differently.
2. **Config-driven rates:** never hardcode 5% / 18% / commission %.
3. **FNF-safe gate:** `config.gst.gstin` empty ⇒ no GST collection, neutral "Taxes & charges" label, no tax invoice. Non-empty ⇒ full engine + invoices.
4. **ECO 9(5):** the platform remits the 5% food GST to the government; it is **never** paid out to the restaurant.

---

## 1. Config (`backend/src/config.ts`)
Add a `gst` block:
```ts
gst: {
  gstin: process.env.GST_GSTIN ?? "",                       // empty = FNF mode (off)
  legalName: process.env.GST_LEGAL_NAME ?? "",
  foodRate: Number(process.env.GST_FOOD_RATE ?? 0.05),      // 5% restaurant service (9(5))
  feeRate: Number(process.env.GST_FEE_RATE ?? 0.18),        // 18% on platform/delivery fees
  // Which order types are treated as "restaurant service through ECO" (9(5)).
  // CONFIRM dine-in/instant-table treatment with CA.
  nineFiveModes: (process.env.GST_9_5_MODES ?? "delivery,pickup,dine_in,quick_dine_in").split(","),
  applyGstOnDeliveryFee: (process.env.GST_ON_DELIVERY_FEE ?? "true") === "true", // CONTESTED — CA
  sacRestaurant: "996331",   // restaurant service
  sacPlatform: "999799",     // other support services (platform fee) — confirm
},
settlement: {
  commissionRate: Number(process.env.COMMISSION_RATE ?? 0),  // 0 for FNF founding partners
  tdsRate: Number(process.env.TDS_194O_RATE ?? 0.001),       // 0.1% (since 1 Oct 2024)
},
```
**FNF default:** leave `GST_GSTIN` unset and `COMMISSION_RATE=0` → engine stays dormant, cash pilot unaffected.

---

## 2. Pricing engine (`backend/src/routes/order.routes.ts` → `priceOrder()`, ~line 61)
Current: `taxPaise = round(subtotal * 0.05)` on food only; no GST on platform/delivery fee; no packaging.

Change to (pseudocode):
```ts
const gstOn = !!config.gst.gstin;                 // false in FNF → no GST collected
const foodGst   = gstOn && is9_5(orderType) ? round(subtotalPaise * config.gst.foodRate) : 0;
const packagingPaise = sum(items packaging) ?? 0; // new, optional per item/restaurant
const packagingGst = gstOn ? round(packagingPaise * config.gst.foodRate) : 0; // rides with food (5%)
const platformFeeGst = gstOn ? round(platformFeePaise * config.gst.feeRate) : 0;
const deliveryFeeGst = gstOn && config.gst.applyGstOnDeliveryFee ? round(deliveryFeePaise * config.gst.feeRate) : 0;

const taxPaise = foodGst + packagingGst + platformFeeGst + deliveryFeeGst;
```
Persist the **component breakdown** (see migration) so invoices/payouts don't re-derive. Keep `total = subtotal + packaging + fees + taxes − discount`.

> Store `food_gst_paise`, `fee_gst_paise`, `packaging_paise` on the order. Expose them in the order GET so the app can show a correct bill summary.

---

## 3. Payout / settlement (`backend/src/routes/restaurant.routes.ts` ~line 897)
Current (wrong): `estimated_payout_paise = total_paise * 0.82` — deducts commission from the **total** (which includes GST + delivery + platform fee).

Correct model per order:
```
restaurant_payout =
    food_value (subtotal)            // menu price the restaurant set
  + packaging_paise                  // restaurant's packaging (their supply)
  − commission (= food_value * commissionRate)
  − GST_on_commission (= commission * feeRate)     // 18% on the platform's commission service
  − TDS_194O (= food_value * tdsRate)              // 0.1% income-tax TDS
```
**Never** add the 5% food GST to the payout — the ECO remits it to the government. Delivery fee and platform fee are the **platform's** revenue, not the restaurant's. Produce an **itemised settlement statement** per order/cycle so restaurants can reconcile and claim ITC on the commission GST.

> Add a `settlements` view/table or compute on read; expose a per-order breakdown in KREW restaurant earnings.

---

## 4. Tax invoice (`backend/src/services/invoice.service.ts` — new)
Only when `config.gst.gstin` is set. Generate a GST-compliant invoice with:
- Platform legal name + **GSTIN**, sequential invoice number series (e.g. `OG/2026-27/000123`), date.
- Customer name; restaurant name + its GSTIN if registered.
- Line items with **SAC** (food 996331), taxable value, CGST+SGST split (2.5%+2.5% intra-state) or IGST (inter-state), fee lines at 18%.
- Note that GST on restaurant service is paid by the ECO under **Section 9(5)**.
- Store invoices in an `invoices` table; expose a PDF/HTML to the customer's order screen.

---

## 5. FNF-safe behavior (no GSTIN)
- `priceOrder`: `gstOn = false` → `taxPaise = 0`; the app's bill summary shows **"Taxes & charges: —"** or hides the GST line (relabel from "GST (5%)" until registered).
- No `invoice.service` output; the order screen shows an **"Order summary"**, not a "Tax invoice".
- Mobile/web bill UI: read the boolean from the order payload (`isTaxInvoice`) to switch label/heading.

> This is the key compliance point: **don't collect a line called "GST" or print a GSTIN until the real one exists.** A format-valid *placeholder* GSTIN may be used only in a **staging** env to test computation + invoice rendering — never in front of a real customer.

---

## 6. Migrations (`database/migrations/`)
`019_order_tax_breakdown.up.sql`:
```sql
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS packaging_paise   integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS food_gst_paise    integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fee_gst_paise     integer NOT NULL DEFAULT 0;
-- (tax_paise stays as the total tax; the above split it for invoices/payouts)
ALTER TABLE order_items
  ADD COLUMN IF NOT EXISTS packaging_paise   integer NOT NULL DEFAULT 0;
```
`020_invoices.up.sql`: `invoices(id, order_id, number, gstin, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise, sac, created_at)`.

---

## 7. File-by-file change list
| File | Change |
|---|---|
| `backend/src/config.ts` | add `gst` + `settlement` blocks |
| `backend/src/routes/order.routes.ts` | rewrite `priceOrder()` tax math; persist breakdown; expose `isTaxInvoice` + line breakdown in order GET |
| `backend/src/routes/restaurant.routes.ts` | fix payout to commission-on-food-value; itemised settlement |
| `backend/src/services/invoice.service.ts` | **new** — tax invoice (gated on GSTIN) |
| `database/migrations/019_*`, `020_*` | tax breakdown + invoices tables |
| `apps/mobile-customer/.../OrderDetailScreen.tsx`, `CheckoutScreen.tsx` | relabel tax line; show "Order summary" vs "Tax invoice" via `isTaxInvoice`; render packaging line |
| `apps/web-krew/.../restaurant/*` | show itemised settlement (commission, GST-on-commission, TDS, net) |

---

## 8. Testing
- **Unit-test `priceOrder()`** for each mode with `gstOn` true/false: assert tax = 0 in FNF mode; assert 5% food + 18% fees when on.
- **Staging only:** set a format-valid placeholder GSTIN, place orders across all four modes, verify invoice rendering + payout statement. Never in production / in front of real users.
- Reuse `scripts/fnf-smoke-test.sh` to confirm the cash pilot path is unchanged with the engine off.

## 9. Confirm with CA before switching on
- Exact rates; **dine-in / instant-table** 9(5) treatment (who issues the bill, especially cash-at-counter); **delivery-fee GST** (contested); SAC for the platform fee; CGST/SGST vs IGST logic; invoice number series format.

---
*Built FNF-safe: with `GST_GSTIN` unset and `COMMISSION_RATE=0`, none of this activates — the cash pilot runs exactly as today.*
