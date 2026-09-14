import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../auth";
import {
  cashReconciliation, financialSummary, gstOutputReport, nineFiveRegister,
  orderStatement, recordCashDeposit, refundStatement, restaurantInvoicesReport,
  settlementRegister, tdsReport, toCsv,
} from "../services/admin-reports.service";
import { todayIST } from "../services/restaurant-finance.service";
import {
  getDuePayouts, getPayoutCycleDetail, runPayoutBatch, simulatePayout, retryPayout, listPayouts,
} from "../services/payout.service";

export const reportsRoutes = Router();
reportsRoutes.use(requireAuth, requireRole("admin", "super_admin"));

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const MONTH = z.string().regex(/^\d{4}-\d{2}$/);

/** from/to default to the current IST month when omitted. */
function parseRange(q: Record<string, unknown>) {
  const today = todayIST();
  const range = z.object({ from: DATE.optional(), to: DATE.optional() }).parse(q);
  return { from: range.from ?? `${today.slice(0, 7)}-01`, to: range.to ?? today };
}

function send(res: import("express").Response, format: unknown, filename: string, csv: string, json: unknown) {
  if (format === "csv") {
    res.setHeader("content-type", "text/csv; charset=utf-8");
    res.setHeader("content-disposition", `attachment; filename="${filename}.csv"`);
    return res.send(csv);
  }
  return res.json(json);
}

// 1. GST output liability (GSTR-1/3B aid)
reportsRoutes.get("/gst-output", async (req, res, next) => {
  try {
    const range = parseRange(req.query as Record<string, unknown>);
    const rows = await gstOutputReport(range);
    send(res, req.query.format, `gst-output-${range.from}-to-${range.to}`, toCsv(rows, [
      { key: "month", label: "Month" },
      { key: "orders", label: "Orders" },
      { key: "taxableFoodPaise", label: "Taxable food+packaging (Rs.)", money: true },
      { key: "foodGstPaise", label: "GST 5% u/s 9(5) (Rs.)", money: true },
      { key: "taxableServicesPaise", label: "Taxable platform services (Rs.)", money: true },
      { key: "servicesGstPaise", label: "GST 18% services (Rs.)", money: true },
      { key: "cgstPaise", label: "CGST (Rs.)", money: true },
      { key: "sgstPaise", label: "SGST (Rs.)", money: true },
      { key: "totalGstPaise", label: "Total GST (Rs.)", money: true },
    ]), { range, rows });
  } catch (e) { next(e); }
});

// 2. Restaurant-wise platform invoices for a month
reportsRoutes.get("/restaurant-invoices", async (req, res, next) => {
  try {
    const month = MONTH.parse(req.query.month ?? todayIST().slice(0, 7));
    const rows = await restaurantInvoicesReport(month);
    send(res, req.query.format, `restaurant-invoices-${month}`, toCsv(rows, [
      { key: "invoiceNo", label: "Invoice No" },
      { key: "restaurantName", label: "Restaurant" },
      { key: "gstin", label: "GSTIN" },
      { key: "orders", label: "Orders" },
      { key: "itemsPaise", label: "Items (Rs.)", money: true },
      { key: "commissionPaise", label: "Commission (Rs.)", money: true },
      { key: "convenienceFeePaise", label: "Convenience fee (Rs.)", money: true },
      { key: "taxablePaise", label: "Taxable (Rs.)", money: true },
      { key: "sgstPaise", label: "SGST 9% (Rs.)", money: true },
      { key: "cgstPaise", label: "CGST 9% (Rs.)", money: true },
      { key: "roundOffPaise", label: "Round off (Rs.)", money: true },
      { key: "totalPaise", label: "Invoice total (Rs.)", money: true },
    ]), { month, rows });
  } catch (e) { next(e); }
});

// 3. Section 9(5) register
reportsRoutes.get("/nine-five-register", async (req, res, next) => {
  try {
    const range = parseRange(req.query as Record<string, unknown>);
    const rows = await nineFiveRegister(range);
    send(res, req.query.format, `9-5-register-${range.from}-to-${range.to}`, toCsv(rows, [
      { key: "month", label: "Month" },
      { key: "restaurantName", label: "Restaurant" },
      { key: "gstin", label: "GSTIN" },
      { key: "orders", label: "Orders" },
      { key: "supplyPaise", label: "Taxable supply items+packaging (Rs.)", money: true },
      { key: "foodGstPaise", label: "GST 5% remitted by platform (Rs.)", money: true },
    ]), { range, rows });
  } catch (e) { next(e); }
});

// 4. TDS 194-O register
reportsRoutes.get("/tds", async (req, res, next) => {
  try {
    const range = parseRange(req.query as Record<string, unknown>);
    const rows = await tdsReport(range);
    send(res, req.query.format, `tds-194o-${range.from}-to-${range.to}`, toCsv(rows, [
      { key: "month", label: "Month" },
      { key: "restaurantName", label: "Restaurant" },
      { key: "gstin", label: "GSTIN" },
      { key: "orders", label: "Orders" },
      { key: "grossPaise", label: "Gross sales (Rs.)", money: true },
      { key: "tdsPaise", label: "TDS 0.1% (Rs.)", money: true },
    ]), { range, rows });
  } catch (e) { next(e); }
});

// 5. Order-wise tax statement
reportsRoutes.get("/order-statement", async (req, res, next) => {
  try {
    const range = parseRange(req.query as Record<string, unknown>);
    const restaurantId = req.query.restaurantId ? z.string().uuid().parse(req.query.restaurantId) : undefined;
    const rows = await orderStatement(range, restaurantId);
    send(res, req.query.format, `order-statement-${range.from}-to-${range.to}`, toCsv(rows as unknown as Record<string, unknown>[], [
      { key: "id", label: "Order ID" },
      { key: "created_at", label: "Created" },
      { key: "restaurant", label: "Restaurant" },
      { key: "order_type", label: "Type" },
      { key: "status", label: "Status" },
      { key: "method", label: "Payment" },
      { key: "subtotal_paise", label: "Items (Rs.)", money: true },
      { key: "packaging_paise", label: "Packaging (Rs.)", money: true },
      { key: "gst_food_paise", label: "GST 5% (Rs.)", money: true },
      { key: "delivery_fee_paise", label: "Delivery fee (Rs.)", money: true },
      { key: "platform_fee_paise", label: "Platform fee (Rs.)", money: true },
      { key: "gst_services_paise", label: "GST 18% (Rs.)", money: true },
      { key: "tip_paise", label: "Tip (Rs.)", money: true },
      { key: "discount_paise", label: "Discount (Rs.)", money: true },
      { key: "total_paise", label: "Total (Rs.)", money: true },
    ]), { range, rows });
  } catch (e) { next(e); }
});

// 6. Financial summary
reportsRoutes.get("/financial-summary", async (req, res, next) => {
  try {
    const range = parseRange(req.query as Record<string, unknown>);
    const summary = await financialSummary(range);
    if (req.query.format === "csv") {
      const rows = Object.entries(summary)
        .filter(([k]) => k !== "from" && k !== "to")
        .map(([metric, value]) => ({
          metric,
          value: /Paise$/.test(metric) ? (Number(value) / 100).toFixed(2) : String(value),
        }));
      return send(res, "csv", `financial-summary-${range.from}-to-${range.to}`,
        toCsv(rows, [{ key: "metric", label: "Metric" }, { key: "value", label: "Value" }]), null);
    }
    res.json(summary);
  } catch (e) { next(e); }
});

// 7. Settlement register (weekly × restaurant)
reportsRoutes.get("/settlements", async (req, res, next) => {
  try {
    const range = parseRange(req.query as Record<string, unknown>);
    const rows = await settlementRegister(range);
    send(res, req.query.format, `settlements-${range.from}-to-${range.to}`, toCsv(rows, [
      { key: "cycleStart", label: "Cycle (Mon)" },
      { key: "restaurantName", label: "Restaurant" },
      { key: "orders", label: "Orders" },
      { key: "itemsPaise", label: "Items (Rs.)", money: true },
      { key: "packagingPaise", label: "Packaging (Rs.)", money: true },
      { key: "grossPaise", label: "Gross (Rs.)", money: true },
      { key: "commissionPaise", label: "Commission (Rs.)", money: true },
      { key: "convenienceFeePaise", label: "Convenience (Rs.)", money: true },
      { key: "gstOnChargesPaise", label: "GST on charges (Rs.)", money: true },
      { key: "netPayoutPaise", label: "Net payout (Rs.)", money: true },
    ]), { range, rows });
  } catch (e) { next(e); }
});

// 8. Cash reconciliation + deposit recording
reportsRoutes.get("/cash-reconciliation", async (req, res, next) => {
  try {
    const range = parseRange(req.query as Record<string, unknown>);
    const rows = await cashReconciliation(range);
    send(res, req.query.format, `cash-reconciliation-${range.from}-to-${range.to}`, toCsv(rows, [
      { key: "driverName", label: "Driver" },
      { key: "phone", label: "Phone" },
      { key: "cashOrders", label: "Cash orders" },
      { key: "cashCollectedPaise", label: "Cash collected (Rs.)", money: true },
      { key: "depositedPaise", label: "Deposited (Rs.)", money: true },
      { key: "variancePaise", label: "Variance (Rs.)", money: true },
    ]), { range, rows });
  } catch (e) { next(e); }
});

// 9. Refund statement (instant OG-wallet credit refunds)
reportsRoutes.get("/refund-statement", async (req, res, next) => {
  try {
    const range = parseRange(req.query as Record<string, unknown>);
    const rows = await refundStatement(range);
    send(res, req.query.format, `refund-statement-${range.from}-to-${range.to}`, toCsv(rows as unknown as Record<string, unknown>[], [
      { key: "id", label: "Refund ID" },
      { key: "created_at", label: "Date" },
      { key: "customer", label: "Customer" },
      { key: "phone", label: "Phone" },
      { key: "restaurant", label: "Restaurant" },
      { key: "order_type", label: "Order type" },
      { key: "provider", label: "Original payment" },
      { key: "credited_to", label: "Credited to" },
      { key: "order_total_paise", label: "Order total (Rs.)", money: true },
      { key: "amount_paise", label: "Refund (Rs.)", money: true },
      { key: "status", label: "Status" },
      { key: "reason", label: "Reason" },
    ]), { range, rows });
  } catch (e) { next(e); }
});

reportsRoutes.post("/cash-deposits", async (req, res, next) => {
  try {
    const body = z.object({
      driverId: z.string().uuid(),
      amountPaise: z.number().int().positive(),
      note: z.string().max(300).optional(),
    }).parse(req.body);
    const row = await recordCashDeposit(body.driverId, body.amountPaise, req.user!.id, body.note);
    res.status(201).json(row);
  } catch (e) { next(e); }
});

// ── Restaurant payouts (OG bank → restaurant bank, weekly) ───────────────────
// Admin-gated (router-level requireRole above). Sandbox for the FNF pilot;
// swaps to RazorpayX Payouts when live keys are configured.

/** Due + blocked cycles: what an admin would pay this week. */
reportsRoutes.get("/payouts/due", async (_req, res, next) => {
  try {
    res.json({ due: await getDuePayouts() });
  } catch (e) { next(e); }
});

/** Payout history (all statuses), newest first. */
reportsRoutes.get("/payouts", async (req, res, next) => {
  try {
    const limit = z.coerce.number().int().min(1).max(500).optional().parse(req.query.limit) ?? 100;
    res.json({ payouts: await listPayouts(limit) });
  } catch (e) { next(e); }
});

/** Review payload: one restaurant's cycle — every completed order + totals,
 *  so an admin can verify before paying that restaurant individually. */
reportsRoutes.get("/payouts/cycle", async (req, res, next) => {
  try {
    const q = z.object({ restaurantId: z.string().uuid(), cycleStart: DATE }).parse(req.query);
    res.json(await getPayoutCycleDetail(q.restaurantId, q.cycleStart));
  } catch (e) { next(e); }
});

/** Run the batch — money only moves on this explicit admin action. Pass a
 *  single cycle to pay one restaurant after review; omit to pay all due. */
reportsRoutes.post("/payouts/run", async (req, res, next) => {
  try {
    const body = z.object({
      cycles: z.array(z.object({
        restaurantId: z.string().uuid(),
        cycleStart: DATE,
      })).optional(),
    }).parse(req.body ?? {});
    const result = await runPayoutBatch(req.user!.id, body.cycles);
    res.json(result);
  } catch (e) { next(e); }
});

/** Sandbox resolution: processing → paid|failed (mirrors payment simulate). */
reportsRoutes.post("/payouts/:id/simulate", async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const body = z.object({ outcome: z.enum(["success", "failure"]) }).parse(req.body);
    res.json(await simulatePayout(id, body.outcome));
  } catch (e) { next(e); }
});

/** Re-run a failed payout. */
reportsRoutes.post("/payouts/:id/retry", async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    res.json(await retryPayout(id, req.user!.id));
  } catch (e) { next(e); }
});
