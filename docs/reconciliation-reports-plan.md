# Reconciliation & Reports Module — Implementation Plan

> Build-from spec for a founder / super-admin **financial reconciliation + reporting** module
> with **CSV / printable / PDF export**. Today the app has a monitoring dashboard (GMV, payments
> by provider, payout approvals) but **no reconciliation and no report export/print.** This adds them.
>
> **Cash-aware & FNF-useful now:** the most valuable pilot piece is **cash reconciliation** (what each
> driver collected vs handed in) — that works on day one. GST/commission figures stay ₹0 until the GST
> engine + a real GSTIN are switched on, so the module is safe and meaningful in the cash pilot.
> Depends on the GST engine breakdown for commission/GST/TDS columns — build that first, or show those
> columns as 0 until it lands.

## What exists vs what's missing (audited)
- **Exists:** `/admin/dashboard` (GMV, payment mix, pipeline), `/admin/payment-reports` (by provider+status), `/admin/analytics` (30-day), `/wallet/payouts` (approve/reject).
- **Missing:** transaction ledger, 3-way reconciliation (gateway/cash ↔ order ↔ payout), per-restaurant settlement statements, per-driver earnings statements, GST filing report, **and any CSV/PDF/print export.**

---

## 1. Reports to deliver (super_admin + founder roles)
Each is a date-range query returning rows + totals; each gets **CSV + print (HTML) + PDF** export.

1. **Financial summary (range):** GMV, order count, collections split **cash vs online**, refunds, discounts, platform fee, delivery fee, net platform revenue.
2. **Cash reconciliation (FNF-critical):** per driver — orders delivered, **cash collected**, cash **handed in / deposited**, variance. (Needs a "cash deposited" record — see migration.)
3. **Restaurant settlement statement:** per restaurant, per cycle — food value + packaging − commission − GST-on-commission − TDS = **net payable**; opening/closing dues. (Reads GST-engine breakdown.)
4. **Driver earnings statement:** per driver — deliveries, base earnings, incentives, − deductions = net; payout status.
5. **GST report (filing aid):** per period — food GST collected & remittable under **9(5)**, 18% on platform/delivery fees, output tax summary mapped toward GSTR-1/3B lines. (₹0 until GSTIN set.) *Confirm format with CA.*
6. **Payment/gateway reconciliation:** when online payments go live — gateway settlement file ↔ `payments` ↔ orders ↔ payouts, flagging unmatched/short/duplicate.

---

## 2. Data model (`database/migrations/`)
`021_reconciliation.up.sql`:
```sql
-- Cash handed in by drivers (for cash reconciliation)
CREATE TABLE IF NOT EXISTS cash_deposits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id uuid NOT NULL REFERENCES users(id),
  amount_paise integer NOT NULL,
  deposited_at timestamptz NOT NULL DEFAULT now(),
  note text,
  recorded_by uuid REFERENCES users(id)
);
-- Optional: settlement cycles to "close" a period per restaurant/driver
CREATE TABLE IF NOT EXISTS settlement_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  party_type text NOT NULL,          -- 'restaurant' | 'driver'
  party_id uuid NOT NULL,
  period_start date NOT NULL,
  period_end date NOT NULL,
  gross_paise integer NOT NULL,
  deductions_paise integer NOT NULL,
  net_paise integer NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cash_deposits_driver ON cash_deposits(driver_id, deposited_at);
```
The line-item financials come from the **orders tax breakdown** added by the GST engine plan (`food_gst_paise`, `fee_gst_paise`, `packaging_paise`) + `payments`/`payouts`. No need to duplicate — reports JOIN and aggregate.

---

## 3. Backend (`backend/src/routes/reports.routes.ts` — new, `requireRole("admin","super_admin")`)
Endpoints (all take `?from=&to=` and `?format=json|csv`):
```
GET /api/v1/reports/financial-summary
GET /api/v1/reports/cash-reconciliation
GET /api/v1/reports/restaurant-settlement?restaurantId=
GET /api/v1/reports/driver-earnings?driverId=
GET /api/v1/reports/gst                 // 0 until GSTIN set
GET /api/v1/reports/payment-reconciliation
POST /api/v1/reports/cash-deposit       // driver/admin records cash handed in
```
- A small `toCsv(rows, columns)` helper (no dependency needed) returns `text/csv` with `Content-Disposition: attachment`.
- Keep money in paise in JSON; format in the UI/CSV.
- Reuse the GST-engine breakdown columns; where absent (engine off), those columns are 0.

---

## 4. Frontend (`apps/web-krew/src/screens/admin/ReportsScreen.tsx` — new)
- Add a **"Reports"** item to the admin sidebar (`SidebarLayout.tsx`), super_admin/admin only.
- Date-range picker + report-type tabs (the 6 reports above).
- Table view with totals row; **Export CSV** (download via Blob), **Print** (`window.print()` with a print stylesheet — pattern already used in `TableQRCodes.tsx`), and optional **PDF** (print-to-PDF first; a real PDF lib later).
- A small **"Record cash deposit"** action for drivers/ops to log cash handed in (feeds report #2).

---

## 5. FNF-safe / phased
- **Now (cash pilot):** financial summary + **cash reconciliation** + driver earnings are genuinely useful with cash data. GST/commission columns show 0 (no GSTIN, 0% commission) — correct, not broken.
- **At go-live (GSTIN + commission set):** settlement statements, GST report, and gateway reconciliation light up automatically from the same queries.
- Print/CSV work throughout.

---

## 6. File-by-file
| File | Change |
|---|---|
| `database/migrations/021_reconciliation.up.sql` | `cash_deposits`, `settlement_runs` |
| `backend/src/routes/reports.routes.ts` | **new** — the 7 endpoints + `toCsv` helper |
| `backend/src/server.ts` | register `reportsRoutes` |
| `apps/web-krew/src/api.ts` | report fetchers + CSV download helper |
| `apps/web-krew/src/screens/admin/ReportsScreen.tsx` | **new** — UI, export, print |
| `apps/web-krew/src/components/SidebarLayout.tsx` | add "Reports" nav (admin/super_admin) |
| `apps/web-krew/src/index.css` | `@media print` stylesheet for clean printed reports |

## 7. Confirm with CA
- Report formats that map to **GSTR-1 / GSTR-3B**; how 9(5) food GST is presented (paid by ECO); TDS (194-O) and TCS treatment in statements; invoice/credit-note linkage.

---
*Order of build: GST engine (provides the financial breakdown) → this module on top. Cash reconciliation can ship independently and is the highest-value pilot piece.*
