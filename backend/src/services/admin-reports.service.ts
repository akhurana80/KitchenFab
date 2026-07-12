import { query } from "../db";
import { PAYABLE_STATUSES } from "./restaurant-finance.service";

/**
 * Admin GST & finance reports (super-admin / founder).
 *
 * Conventions shared by every report:
 *  - Periods are IST calendar dates; `from`/`to` are inclusive YYYY-MM-DD.
 *  - "Realized" orders = PAYABLE_STATUSES (delivered / picked_up / completed),
 *    matching the restaurant finance module so totals tie out.
 *  - GST figures read the persisted per-order split (orders.gst_food_paise = 5%
 *    on items+packaging under Section 9(5); orders.gst_services_paise = 18% on
 *    platform + delivery fees), so reports never re-derive tax.
 *  - Money stays in paise in JSON; CSV renders rupees with 2 decimals.
 */

const PAYABLE = PAYABLE_STATUSES as unknown as string[];

// An order is "online" when it has a successful payment row; otherwise cash.
const PAID_ONLINE_SQL = `exists (select 1 from payments p where p.order_id = o.id and p.status = 'paid')`;
const IST_DATE = `(o.created_at at time zone 'Asia/Kolkata')::date`;
const IST_MONTH = `to_char((o.created_at at time zone 'Asia/Kolkata'), 'YYYY-MM')`;

// TDS u/s 194-O on gross sales through the platform (0.1% since 1 Oct 2024).
const TDS_RATE = 0.001;

type Range = { from: string; to: string };

function rangeWhere(paramOffset: number) {
  return `${IST_DATE} between $${paramOffset}::date and $${paramOffset + 1}::date`;
}

// ── 1. GST output liability (monthly, for GSTR-1/3B) ────────────────────────
export async function gstOutputReport({ from, to }: Range) {
  const r = await query<{
    month: string; orders: string; food_gst_paise: string; services_gst_paise: string;
    taxable_food_paise: string; taxable_services_paise: string;
  }>(
    `select ${IST_MONTH} as month,
            count(*) as orders,
            coalesce(sum(o.gst_food_paise), 0) as food_gst_paise,
            coalesce(sum(o.gst_services_paise), 0) as services_gst_paise,
            coalesce(sum(o.subtotal_paise + o.packaging_paise), 0) as taxable_food_paise,
            coalesce(sum(o.platform_fee_paise + o.delivery_fee_paise), 0) as taxable_services_paise
     from orders o
     where o.status = any($1) and ${rangeWhere(2)}
     group by 1 order by 1`,
    [PAYABLE, from, to]
  );
  return r.rows.map(row => {
    const food = Number(row.food_gst_paise);
    const services = Number(row.services_gst_paise);
    return {
      month: row.month,
      orders: Number(row.orders),
      taxableFoodPaise: Number(row.taxable_food_paise),
      foodGstPaise: food,               // 5% under Section 9(5), remitted by platform
      taxableServicesPaise: Number(row.taxable_services_paise),
      servicesGstPaise: services,       // 18% on platform services
      // Intra-state split (CGST + SGST halves); confirm IGST cases with CA.
      cgstPaise: Math.floor(food / 2) + Math.floor(services / 2),
      sgstPaise: Math.ceil(food / 2) + Math.ceil(services / 2),
      totalGstPaise: food + services,
    };
  });
}

// ── 2. Restaurant-wise platform invoices (B2B, for a month) ─────────────────
export async function restaurantInvoicesReport(month: string) {
  const r = await query<{
    id: string; name: string; gst_number: string | null;
    commission_rate: string; convenience_fee_paise: string;
    orders: string; items_paise: string;
  }>(
    `select r.id, r.name, r.gst_number, r.commission_rate, r.convenience_fee_paise,
            count(o.id) as orders, coalesce(sum(o.subtotal_paise), 0) as items_paise
     from restaurants r
     join orders o on o.restaurant_id = r.id
     where o.status = any($1) and ${IST_MONTH} = $2
     group by r.id, r.name, r.gst_number, r.commission_rate, r.convenience_fee_paise
     order by r.name`,
    [PAYABLE, month]
  );
  return r.rows.map(row => {
    const commissionPaise = Math.round((Number(row.items_paise) * Number(row.commission_rate)) / 100);
    const convenienceFeePaise = Number(row.orders) * Number(row.convenience_fee_paise);
    const taxablePaise = commissionPaise + convenienceFeePaise;
    const sgstPaise = Math.round(taxablePaise * 0.09);
    const cgstPaise = Math.round(taxablePaise * 0.09);
    const rawTotal = taxablePaise + sgstPaise + cgstPaise;
    const totalPaise = Math.round(rawTotal / 100) * 100;   // whole-rupee invoice
    return {
      invoiceNo: `KF-${month.replace("-", "")}-${row.id.slice(0, 8).toUpperCase()}`,
      restaurantId: row.id,
      restaurantName: row.name,
      gstin: row.gst_number,
      orders: Number(row.orders),
      itemsPaise: Number(row.items_paise),
      commissionPaise, convenienceFeePaise, taxablePaise, sgstPaise, cgstPaise,
      roundOffPaise: totalPaise - rawTotal,
      totalPaise,
    };
  });
}

// ── 3. Section 9(5) register: food GST collected per restaurant ─────────────
export async function nineFiveRegister({ from, to }: Range) {
  const r = await query<{
    month: string; restaurant_id: string; name: string; gst_number: string | null;
    orders: string; supply_paise: string; food_gst_paise: string;
  }>(
    `select ${IST_MONTH} as month, r.id as restaurant_id, r.name, r.gst_number,
            count(o.id) as orders,
            coalesce(sum(o.subtotal_paise + o.packaging_paise), 0) as supply_paise,
            coalesce(sum(o.gst_food_paise), 0) as food_gst_paise
     from orders o join restaurants r on r.id = o.restaurant_id
     where o.status = any($1) and ${rangeWhere(2)}
     group by 1, r.id, r.name, r.gst_number
     order by 1, r.name`,
    [PAYABLE, from, to]
  );
  return r.rows.map(row => ({
    month: row.month,
    restaurantId: row.restaurant_id,
    restaurantName: row.name,
    gstin: row.gst_number,
    orders: Number(row.orders),
    supplyPaise: Number(row.supply_paise),          // items + packaging (taxable value)
    foodGstPaise: Number(row.food_gst_paise),       // 5% platform remits u/s 9(5)
  }));
}

// ── 4. TDS 194-O register (0.1% of restaurant gross) ────────────────────────
export async function tdsReport({ from, to }: Range) {
  const r = await query<{
    month: string; restaurant_id: string; name: string; gst_number: string | null;
    orders: string; gross_paise: string;
  }>(
    `select ${IST_MONTH} as month, r.id as restaurant_id, r.name, r.gst_number,
            count(o.id) as orders,
            coalesce(sum(o.subtotal_paise + o.packaging_paise), 0) as gross_paise
     from orders o join restaurants r on r.id = o.restaurant_id
     where o.status = any($1) and ${rangeWhere(2)}
     group by 1, r.id, r.name, r.gst_number
     order by 1, r.name`,
    [PAYABLE, from, to]
  );
  return r.rows.map(row => ({
    month: row.month,
    restaurantId: row.restaurant_id,
    restaurantName: row.name,
    gstin: row.gst_number,
    orders: Number(row.orders),
    grossPaise: Number(row.gross_paise),
    tdsPaise: Math.round(Number(row.gross_paise) * TDS_RATE),
  }));
}

// ── 5. Order-wise tax statement ──────────────────────────────────────────────
export async function orderStatement({ from, to }: Range, restaurantId?: string) {
  const params: unknown[] = [PAYABLE, from, to];
  let filter = "";
  if (restaurantId) {
    params.push(restaurantId);
    filter = ` and o.restaurant_id = $${params.length}`;
  }
  const r = await query<{
    id: string; created_at: string; order_type: string; status: string; restaurant: string;
    subtotal_paise: number; packaging_paise: number; gst_food_paise: number;
    delivery_fee_paise: number; platform_fee_paise: number; gst_services_paise: number;
    tip_paise: number; discount_paise: number; total_paise: number; online: boolean;
  }>(
    `select o.id, o.created_at, o.order_type, o.status, r.name as restaurant,
            o.subtotal_paise, o.packaging_paise, o.gst_food_paise,
            o.delivery_fee_paise, o.platform_fee_paise, o.gst_services_paise,
            o.tip_paise, o.discount_paise, o.total_paise,
            ${PAID_ONLINE_SQL} as online
     from orders o join restaurants r on r.id = o.restaurant_id
     where o.status = any($1) and ${rangeWhere(2)}${filter}
     order by o.created_at
     limit 5000`,
    params
  );
  return r.rows.map(o => ({ ...o, method: o.online ? "online" : "cash" }));
}

// ── 6. Financial summary ─────────────────────────────────────────────────────
export async function financialSummary({ from, to }: Range) {
  const [orders, refunds] = await Promise.all([
    query<{
      orders: string; gmv_paise: string; items_paise: string; packaging_paise: string;
      delivery_fees_paise: string; platform_fees_paise: string; tips_paise: string;
      discounts_paise: string; gst_food_paise: string; gst_services_paise: string;
      cash_collected_paise: string; online_collected_paise: string;
    }>(
      `select count(*) as orders,
              coalesce(sum(o.total_paise), 0) as gmv_paise,
              coalesce(sum(o.subtotal_paise), 0) as items_paise,
              coalesce(sum(o.packaging_paise), 0) as packaging_paise,
              coalesce(sum(o.delivery_fee_paise), 0) as delivery_fees_paise,
              coalesce(sum(o.platform_fee_paise), 0) as platform_fees_paise,
              coalesce(sum(o.tip_paise), 0) as tips_paise,
              coalesce(sum(o.discount_paise), 0) as discounts_paise,
              coalesce(sum(o.gst_food_paise), 0) as gst_food_paise,
              coalesce(sum(o.gst_services_paise), 0) as gst_services_paise,
              coalesce(sum(o.total_paise) filter (where not ${PAID_ONLINE_SQL}), 0) as cash_collected_paise,
              coalesce(sum(o.total_paise) filter (where ${PAID_ONLINE_SQL}), 0) as online_collected_paise
       from orders o
       where o.status = any($1) and ${rangeWhere(2)}`,
      [PAYABLE, from, to]
    ),
    query<{ refunds: string; refunded_paise: string }>(
      `select count(*) as refunds, coalesce(sum(rf.amount_paise), 0) as refunded_paise
       from refunds rf join orders o on o.id = rf.order_id
       where ${rangeWhere(1)}`,
      [from, to]
    ),
  ]);
  const s = orders.rows[0];
  return {
    from, to,
    orders: Number(s.orders),
    gmvPaise: Number(s.gmv_paise),
    itemsPaise: Number(s.items_paise),
    packagingPaise: Number(s.packaging_paise),
    deliveryFeesPaise: Number(s.delivery_fees_paise),
    platformFeesPaise: Number(s.platform_fees_paise),
    tipsPaise: Number(s.tips_paise),
    discountsPaise: Number(s.discounts_paise),
    gstFoodPaise: Number(s.gst_food_paise),
    gstServicesPaise: Number(s.gst_services_paise),
    cashCollectedPaise: Number(s.cash_collected_paise),
    onlineCollectedPaise: Number(s.online_collected_paise),
    refunds: Number(refunds.rows[0].refunds),
    refundedPaise: Number(refunds.rows[0].refunded_paise),
  };
}

// ── 7. Settlement register (weekly cycles × restaurant, admin-wide) ─────────
export async function settlementRegister({ from, to }: Range) {
  const r = await query<{
    cycle_start: string; restaurant_id: string; name: string;
    commission_rate: string; convenience_fee_paise: string;
    orders: string; items_paise: string; packaging_paise: string;
  }>(
    `select (date_trunc('week', (o.created_at at time zone 'Asia/Kolkata')))::date::text as cycle_start,
            r.id as restaurant_id, r.name, r.commission_rate, r.convenience_fee_paise,
            count(o.id) as orders,
            coalesce(sum(o.subtotal_paise), 0) as items_paise,
            coalesce(sum(o.packaging_paise), 0) as packaging_paise
     from orders o join restaurants r on r.id = o.restaurant_id
     where o.status = any($1) and ${rangeWhere(2)}
     group by 1, r.id, r.name, r.commission_rate, r.convenience_fee_paise
     order by 1 desc, r.name`,
    [PAYABLE, from, to]
  );
  return r.rows.map(row => {
    const items = Number(row.items_paise);
    const packaging = Number(row.packaging_paise);
    const commission = Math.round((items * Number(row.commission_rate)) / 100);
    const convenience = Number(row.orders) * Number(row.convenience_fee_paise);
    const gstOnCharges = Math.round((commission + convenience) * 0.18);
    return {
      cycleStart: row.cycle_start,
      restaurantId: row.restaurant_id,
      restaurantName: row.name,
      orders: Number(row.orders),
      itemsPaise: items,
      packagingPaise: packaging,
      grossPaise: items + packaging,
      commissionPaise: commission,
      convenienceFeePaise: convenience,
      gstOnChargesPaise: gstOnCharges,
      netPayoutPaise: items + packaging - commission - convenience - gstOnCharges,
    };
  });
}

// ── 8. Cash reconciliation (per driver) ──────────────────────────────────────
export async function cashReconciliation({ from, to }: Range) {
  const r = await query<{
    driver_id: string; driver_name: string | null; phone: string | null;
    cash_orders: string; cash_collected_paise: string; deposited_paise: string;
  }>(
    `select d.id as driver_id,
            coalesce(d.name, trim(coalesce(d.first_name,'') || ' ' || coalesce(d.last_name,''))) as driver_name,
            d.phone,
            count(o.id) filter (where o.id is not null) as cash_orders,
            coalesce(sum(o.total_paise), 0) as cash_collected_paise,
            coalesce((select sum(cd.amount_paise) from cash_deposits cd
                      where cd.driver_id = d.id
                        and (cd.deposited_at at time zone 'Asia/Kolkata')::date between $2::date and $3::date), 0) as deposited_paise
     from users d
     left join orders o on o.driver_id = d.id
        and o.status = any($1)
        and o.order_type = 'delivery'
        and not ${PAID_ONLINE_SQL}
        and ${rangeWhere(2)}
     where d.role = 'driver'
     group by d.id, driver_name, d.phone
     having count(o.id) > 0
         or coalesce((select sum(cd.amount_paise) from cash_deposits cd
                      where cd.driver_id = d.id
                        and (cd.deposited_at at time zone 'Asia/Kolkata')::date between $2::date and $3::date), 0) > 0
     order by driver_name nulls last`,
    [PAYABLE, from, to]
  );
  return r.rows.map(row => {
    const collected = Number(row.cash_collected_paise);
    const deposited = Number(row.deposited_paise);
    return {
      driverId: row.driver_id,
      driverName: row.driver_name || row.phone || row.driver_id.slice(0, 8),
      phone: row.phone,
      cashOrders: Number(row.cash_orders),
      cashCollectedPaise: collected,
      depositedPaise: deposited,
      variancePaise: deposited - collected,   // negative = cash still with driver
    };
  });
}

// ── 9. Refund statement (per-refund audit trail) ────────────────────────────
// Refunds resolve as instant OG-wallet credits (see payment.service.ts), so
// every row here is money already returned to the customer. `provider` is the
// original payment gateway; the credit itself lands in the customer's wallet.
// Filtered by the refund's own date, not the order's.
export async function refundStatement({ from, to }: Range) {
  const r = await query<{
    id: string; created_at: string; customer: string | null; phone: string | null;
    restaurant: string | null; order_type: string | null; provider: string;
    order_total_paise: number; amount_paise: number; status: string; reason: string | null;
  }>(
    `select rf.id, rf.created_at,
            coalesce(c.name, nullif(trim(coalesce(c.first_name,'') || ' ' || coalesce(c.last_name,'')), '')) as customer,
            c.phone,
            rt.name as restaurant,
            o.order_type,
            rf.provider,
            o.total_paise as order_total_paise,
            rf.amount_paise,
            rf.status,
            rf.reason
     from refunds rf
     join orders o on o.id = rf.order_id
     left join users c on c.id = o.customer_id
     left join restaurants rt on rt.id = o.restaurant_id
     where (rf.created_at at time zone 'Asia/Kolkata')::date between $1::date and $2::date
     order by rf.created_at
     limit 5000`,
    [from, to]
  );
  return r.rows.map(row => ({ ...row, credited_to: "OG wallet" }));
}

export async function recordCashDeposit(driverId: string, amountPaise: number, recordedBy: string, note?: string) {
  const r = await query(
    `insert into cash_deposits (driver_id, amount_paise, note, recorded_by)
     values ($1, $2, $3, $4) returning *`,
    [driverId, amountPaise, note ?? null, recordedBy]
  );
  return r.rows[0];
}

// ── CSV helper ───────────────────────────────────────────────────────────────
export function toCsv<T extends Record<string, unknown>>(
  rows: T[],
  columns: Array<{ key: keyof T & string; label: string; money?: boolean }>
): string {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const cell = (row: T, c: { key: keyof T & string; money?: boolean }) => {
    const v = row[c.key];
    if (v == null) return "";
    if (c.money) return (Number(v) / 100).toFixed(2);
    return esc(String(v));
  };
  return [
    columns.map(c => esc(c.label)).join(","),
    ...rows.map(r => columns.map(c => cell(r, c)).join(",")),
  ].join("\n");
}
