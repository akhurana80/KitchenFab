import { query } from "../db";

/**
 * Restaurant finance: weekly payout cycles + monthly tax invoices.
 *
 * Cycle model (mirrors Zomato's merchant payouts):
 *  - Cycles run Monday → Sunday in IST.
 *  - Payout lands the following Wednesday (cycle end + 3 days), "by 9 PM".
 *  - Restaurant gross = item subtotal + packaging charge (tips belong to riders;
 *    GST/platform/delivery fees belong to the platform, so none of those count).
 *  - Platform deducts: commission (% of item subtotal), a flat per-order
 *    convenience fee, and 18% GST on those two charges.
 *  - Monthly tax invoices bill the same charges with SGST 9% + CGST 9%.
 */

export const PAYABLE_STATUSES = ["delivered", "picked_up", "completed"] as const;

export type FinanceConfig = {
  id: string;
  name: string;
  address: string;
  gst_number: string | null;
  owner_id: string | null;
  contact_name: string | null;
  commission_rate: number;
  convenience_fee_paise: number;
};

export async function getFinanceConfig(restaurantId: string): Promise<FinanceConfig | null> {
  const r = await query<FinanceConfig>(
    `select id, name, address, gst_number, owner_id, contact_name,
            commission_rate, convenience_fee_paise
     from restaurants where id = $1`,
    [restaurantId]
  );
  return r.rows[0] ?? null;
}

// ── Date helpers (pure YYYY-MM-DD string math, IST-anchored) ─────────────────

export function todayIST(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Monday of the ISO week containing the given date. */
export function weekStart(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay(); // 0=Sun..6=Sat
  return addDays(isoDate, dow === 0 ? -6 : 1 - dow);
}

export function formatCycleLabel(start: string, end: string): string {
  const fmt = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" });
  };
  const yy = end.slice(2, 4);
  return `${fmt(start)} - ${fmt(end)}'${yy}`;
}

// ── Payout cycles ────────────────────────────────────────────────────────────

export type PayoutCycle = {
  cycleStart: string;         // YYYY-MM-DD (Monday)
  cycleEnd: string;           // YYYY-MM-DD (Sunday)
  payoutDate: string;         // YYYY-MM-DD (Wednesday after)
  label: string;              // "29 Jun - 05 Jul'26"
  orders: number;
  grossPaise: number;         // items + packaging
  itemsPaise: number;
  packagingPaise: number;
  commissionPaise: number;
  convenienceFeePaise: number;
  gstOnChargesPaise: number;  // 18% on commission + convenience
  netPayoutPaise: number;
  status: "current" | "processing" | "paid";
};

function buildCycle(
  cfg: FinanceConfig,
  cycleStart: string,
  orders: number,
  itemsPaise: number,
  packagingPaise: number,
  today: string
): PayoutCycle {
  const grossPaise = itemsPaise + packagingPaise;
  const commissionPaise = Math.round((itemsPaise * Number(cfg.commission_rate)) / 100);
  const convenienceFeePaise = orders * Number(cfg.convenience_fee_paise);
  const gstOnChargesPaise = Math.round((commissionPaise + convenienceFeePaise) * 0.18);
  const netPayoutPaise = grossPaise - commissionPaise - convenienceFeePaise - gstOnChargesPaise;
  const cycleEnd = addDays(cycleStart, 6);
  const payoutDate = addDays(cycleStart, 9); // Sunday + 3 = Wednesday
  const status: PayoutCycle["status"] =
    today >= cycleStart && today <= cycleEnd ? "current"
    : today >= payoutDate ? "paid"
    : "processing";
  return {
    cycleStart, cycleEnd, payoutDate,
    label: formatCycleLabel(cycleStart, cycleEnd),
    orders, grossPaise, itemsPaise, packagingPaise,
    commissionPaise, convenienceFeePaise, gstOnChargesPaise, netPayoutPaise,
    status,
  };
}

export async function getPayoutCycles(cfg: FinanceConfig): Promise<{ currentCycle: PayoutCycle; pastCycles: PayoutCycle[] }> {
  const rows = await query<{ cycle_start: string; orders: string; items_paise: string; packaging_paise: string }>(
    `select (date_trunc('week', (o.created_at at time zone 'Asia/Kolkata')))::date::text as cycle_start,
            count(*) as orders,
            coalesce(sum(o.subtotal_paise), 0) as items_paise,
            coalesce(sum(o.packaging_paise), 0) as packaging_paise
     from orders o
     where o.restaurant_id = $1
       and o.status = any($2)
     group by 1
     order by 1 desc
     limit 26`,
    [cfg.id, PAYABLE_STATUSES as unknown as string[]]
  );

  const today = todayIST();
  const currentStart = weekStart(today);
  const byStart = new Map(rows.rows.map(r => [r.cycle_start, r]));

  const cur = byStart.get(currentStart);
  const currentCycle = buildCycle(
    cfg, currentStart,
    Number(cur?.orders ?? 0), Number(cur?.items_paise ?? 0), Number(cur?.packaging_paise ?? 0),
    today
  );

  const pastCycles = rows.rows
    .filter(r => r.cycle_start < currentStart)
    .map(r => buildCycle(cfg, r.cycle_start, Number(r.orders), Number(r.items_paise), Number(r.packaging_paise), today));

  return { currentCycle, pastCycles };
}

export async function getCycleOrders(cfg: FinanceConfig, cycleStart: string) {
  const cycleEnd = addDays(cycleStart, 6);
  const rows = await query<{
    id: string; created_at: string; order_type: string; status: string;
    subtotal_paise: number; packaging_paise: number;
  }>(
    `select o.id, o.created_at, o.order_type, o.status, o.subtotal_paise, o.packaging_paise
     from orders o
     where o.restaurant_id = $1
       and o.status = any($2)
       and (o.created_at at time zone 'Asia/Kolkata')::date between $3::date and $4::date
     order by o.created_at`,
    [cfg.id, PAYABLE_STATUSES as unknown as string[], cycleStart, cycleEnd]
  );
  return rows.rows;
}

// ── Monthly tax invoices ─────────────────────────────────────────────────────

export type RestaurantInvoice = {
  invoiceNo: string;          // KF-YYYYMM-XXXXXXXX
  period: string;             // YYYY-MM
  periodStart: string;
  periodEnd: string;
  orders: number;
  commissionPaise: number;
  convenienceFeePaise: number;
  taxablePaise: number;
  sgstPaise: number;
  cgstPaise: number;
  /** Adjustment (±) applied so the final invoice value is a whole rupee. */
  roundOffPaise: number;
  totalPaise: number;
};

function buildInvoice(cfg: FinanceConfig, month: string, orders: number, itemsPaise: number): RestaurantInvoice {
  const commissionPaise = Math.round((itemsPaise * Number(cfg.commission_rate)) / 100);
  const convenienceFeePaise = orders * Number(cfg.convenience_fee_paise);
  const taxablePaise = commissionPaise + convenienceFeePaise;
  const sgstPaise = Math.round(taxablePaise * 0.09);
  const cgstPaise = Math.round(taxablePaise * 0.09);
  // Round the FINAL invoice value to the nearest whole rupee (Sec 170 CGST),
  // not each line — carry the difference as an explicit round-off adjustment.
  const rawTotalPaise = taxablePaise + sgstPaise + cgstPaise;
  const totalPaise = Math.round(rawTotalPaise / 100) * 100;
  const roundOffPaise = totalPaise - rawTotalPaise;
  const periodStart = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const periodEnd = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); // last day of month
  return {
    invoiceNo: `KF-${month.replace("-", "")}-${cfg.id.slice(0, 8).toUpperCase()}`,
    period: month, periodStart, periodEnd, orders,
    commissionPaise, convenienceFeePaise, taxablePaise, sgstPaise, cgstPaise,
    roundOffPaise, totalPaise,
  };
}

export async function getMonthlyInvoices(cfg: FinanceConfig): Promise<RestaurantInvoice[]> {
  const rows = await query<{ month: string; orders: string; items_paise: string }>(
    `select to_char((o.created_at at time zone 'Asia/Kolkata'), 'YYYY-MM') as month,
            count(*) as orders,
            coalesce(sum(o.subtotal_paise), 0) as items_paise
     from orders o
     where o.restaurant_id = $1
       and o.status = any($2)
     group by 1
     order by 1 desc
     limit 24`,
    [cfg.id, PAYABLE_STATUSES as unknown as string[]]
  );
  const currentMonth = todayIST().slice(0, 7);
  // Invoices are issued for completed months only (Zomato bills at month end).
  return rows.rows
    .filter(r => r.month < currentMonth)
    .map(r => buildInvoice(cfg, r.month, Number(r.orders), Number(r.items_paise)));
}

export async function getMonthlyInvoice(cfg: FinanceConfig, month: string): Promise<RestaurantInvoice | null> {
  const rows = await query<{ orders: string; items_paise: string }>(
    `select count(*) as orders, coalesce(sum(o.subtotal_paise), 0) as items_paise
     from orders o
     where o.restaurant_id = $1
       and o.status = any($2)
       and to_char((o.created_at at time zone 'Asia/Kolkata'), 'YYYY-MM') = $3`,
    [cfg.id, PAYABLE_STATUSES as unknown as string[], month]
  );
  const orders = Number(rows.rows[0]?.orders ?? 0);
  if (orders === 0) return null;
  return buildInvoice(cfg, month, orders, Number(rows.rows[0].items_paise));
}

// ── Invoice HTML (Zomato-style tax invoice, printable) ───────────────────────

const rupees = (paise: number) =>
  (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Restaurant-controlled fields (name/address/contact/GSTIN) are set at
// onboarding, so escape them before embedding in the invoice HTML.
const esc = (s: string) =>
  String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));

export function renderInvoiceHtml(cfg: FinanceConfig, inv: RestaurantInvoice): string {
  const monthLabel = new Date(Date.UTC(Number(inv.period.slice(0, 4)), Number(inv.period.slice(5, 7)) - 1, 1))
    .toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
  const fmtDate = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
  };
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>Tax Invoice ${inv.invoiceNo}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  body { font-family: -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; color: #1a1a1a; margin: 0; background: #f5f5f5; }
  .page { max-width: 760px; margin: 24px auto; background: #fff; padding: 40px; box-shadow: 0 1px 4px rgba(0,0,0,.12); }
  .brand { font-size: 26px; font-weight: 800; letter-spacing: -0.5px; }
  .brand span { color: #F59E0B; }
  h1 { text-align: center; font-size: 20px; margin: 18px 0 2px; }
  .orig { text-align: center; font-size: 11px; font-weight: 700; letter-spacing: 1px; margin-bottom: 24px; }
  .sect { font-weight: 700; margin: 18px 0 6px; font-size: 14px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 24px; font-size: 12.5px; line-height: 1.55; }
  .grid b { font-weight: 600; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
  th, td { border: 1px solid #ccc; padding: 8px 10px; text-align: left; }
  th { background: #f3f3f3; }
  td.num, th.num { text-align: right; }
  .total td { font-weight: 700; }
  .foot { margin-top: 28px; font-size: 11px; color: #555; line-height: 1.6; }
  @media print { body { background: #fff; } .page { box-shadow: none; margin: 0; } }
</style></head>
<body><div class="page">
  <div class="brand">Kitchen<span>Fab</span></div>
  <h1>Tax Invoice</h1>
  <div class="orig">ORIGINAL FOR RECIPIENT</div>

  <div class="sect">Platform Details</div>
  <div class="grid">
    <div><b>Entity:</b> KitchenFab (OG Online Ordering Platform)</div>
    <div><b>Invoice No:</b> ${inv.invoiceNo}</div>
    <div><b>Service:</b> Online Ordering Support Service</div>
    <div><b>Invoice Date:</b> ${fmtDate(inv.periodEnd)}</div>
    <div><b>HSN Code:</b> 998599</div>
    <div><b>Place of supply:</b> Delhi (7)</div>
  </div>

  <div class="sect">Merchant Details</div>
  <div class="grid">
    <div><b>Trade Name:</b> ${esc(cfg.name)}</div>
    <div><b>Restaurant ID:</b> ${cfg.id.slice(0, 8).toUpperCase()}</div>
    <div><b>Entity Name:</b> ${esc(cfg.contact_name ?? cfg.name)}</div>
    <div><b>GSTIN:</b> ${esc(cfg.gst_number ?? "—")}</div>
    <div style="grid-column: 1 / -1"><b>Address:</b> ${esc(cfg.address)}</div>
  </div>

  <div class="sect">Service Details — Period: ${fmtDate(inv.periodStart)} to ${fmtDate(inv.periodEnd)} (${monthLabel}, ${inv.orders} orders)</div>
  <table>
    <tr><th style="width:48px">Sr. No</th><th>Particulars</th><th class="num" style="width:140px">Amount (Rs.)</th></tr>
    <tr><td>1</td><td>Convenience Fee</td><td class="num">${rupees(inv.convenienceFeePaise)}</td></tr>
    <tr><td>2</td><td>Commission for usage of KitchenFab's Online Ordering Platform</td><td class="num">${rupees(inv.commissionPaise)}</td></tr>
    <tr><td></td><td style="text-align:right">Taxable Amount</td><td class="num">${rupees(inv.taxablePaise)}</td></tr>
    <tr><td></td><td style="text-align:right">SGST @ 9.00%</td><td class="num">${rupees(inv.sgstPaise)}</td></tr>
    <tr><td></td><td style="text-align:right">CGST @ 9.00%</td><td class="num">${rupees(inv.cgstPaise)}</td></tr>
    ${inv.roundOffPaise !== 0 ? `<tr><td></td><td style="text-align:right">Round off</td><td class="num">${inv.roundOffPaise < 0 ? "−" : "+"}${rupees(Math.abs(inv.roundOffPaise))}</td></tr>` : ""}
    <tr class="total"><td></td><td style="text-align:right">Total Amount</td><td class="num">${rupees(inv.totalPaise)}</td></tr>
  </table>

  <div class="foot">
    Supply attracts reverse charge: No · This is a system-generated invoice for platform charges
    (commission + convenience fee) deducted from your weekly payouts during the period above.
    Use your browser's Print / Save-as-PDF to download a copy.
  </div>
</div></body></html>`;
}

// ── CSV cycle report ─────────────────────────────────────────────────────────

export function renderCycleCsv(
  cfg: FinanceConfig,
  cycle: PayoutCycle,
  orders: Awaited<ReturnType<typeof getCycleOrders>>
): string {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  // Plain decimals in CSV cells — locale thousand-separators would split columns.
  const rupees = (paise: number) => (paise / 100).toFixed(2);
  const lines = [
    `Payout report,${esc(cfg.name)},Cycle,${cycle.label},Payout date,${cycle.payoutDate}`,
    "Order ID,Date (IST),Type,Status,Items (Rs.),Packaging (Rs.),Gross (Rs.),Commission (Rs.),Convenience fee (Rs.),GST on charges (Rs.),Net (Rs.)",
  ];
  for (const o of orders) {
    const items = Number(o.subtotal_paise);
    const pack = Number(o.packaging_paise);
    const commission = Math.round((items * Number(cfg.commission_rate)) / 100);
    const conv = Number(cfg.convenience_fee_paise);
    const gst = Math.round((commission + conv) * 0.18);
    const net = items + pack - commission - conv - gst;
    const dt = new Date(o.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
    lines.push([
      o.id.slice(0, 8).toUpperCase(), esc(dt), o.order_type, o.status,
      rupees(items), rupees(pack), rupees(items + pack),
      rupees(commission), rupees(conv), rupees(gst), rupees(net),
    ].join(","));
  }
  lines.push("");
  lines.push(`Totals,,,${cycle.orders} orders,${rupees(cycle.itemsPaise)},${rupees(cycle.packagingPaise)},${rupees(cycle.grossPaise)},${rupees(cycle.commissionPaise)},${rupees(cycle.convenienceFeePaise)},${rupees(cycle.gstOnChargesPaise)},${rupees(cycle.netPayoutPaise)}`);
  return lines.join("\n");
}
