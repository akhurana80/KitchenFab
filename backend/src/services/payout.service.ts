import { query } from "../db";
import { sendPushToUser } from "./push.service";
import {
  getFinanceConfig,
  getPayoutCycles,
  getCycleOrders,
  todayIST,
  type PayoutCycle,
} from "./restaurant-finance.service";
import {
  getPayoutProvider,
  type PayoutProviderName,
} from "./payout-provider";

/**
 * Restaurant payout orchestration. The finance service computes each weekly
 * cycle's net amount; this service persists a payout row per (restaurant, cycle),
 * drives it through the payout provider, and exposes the due-batch + history the
 * admin console and restaurant screens read.
 *
 * Money only moves on an explicit admin runPayoutBatch() call — no cron. The
 * unique(restaurant_id, cycle_start) constraint makes every run idempotent.
 */

export type PayoutStatus = "pending" | "processing" | "paid" | "failed";

export type PayoutRow = {
  id: string;
  restaurantId: string;
  restaurantName: string;
  cycleStart: string;
  cycleEnd: string;
  payoutDate: string;
  ordersCount: number;
  grossPaise: number;
  commissionPaise: number;
  convenienceFeePaise: number;
  gstOnChargesPaise: number;
  netPaise: number;
  bankName: string | null;
  ifscCode: string | null;
  accountLast4: string | null;
  status: PayoutStatus;
  provider: PayoutProviderName;
  providerRef: string | null;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
};

/** A cycle that is owed but has no payout row yet (or a retryable failed one). */
export type DuePayout = {
  restaurantId: string;
  restaurantName: string;
  cycle: PayoutCycle;
  bankName: string | null;
  ifscCode: string | null;
  accountLast4: string | null;
  hasBankDetails: boolean;
  existingPayoutId: string | null;     // set when a failed row is retryable
  existingStatus: PayoutStatus | null;
  blocked: boolean;                     // true when bank details are missing
};

type RestaurantBank = {
  id: string;
  name: string;
  owner_id: string | null;
  bank_name: string | null;
  ifsc_code: string | null;
  bank_account_number: string | null;
  bank_account_last4: string | null;
};

function mapRow(r: Record<string, unknown>): PayoutRow {
  return {
    id: String(r.id),
    restaurantId: String(r.restaurant_id),
    restaurantName: String(r.restaurant_name ?? ""),
    cycleStart: String(r.cycle_start),
    cycleEnd: String(r.cycle_end),
    payoutDate: String(r.payout_date),
    ordersCount: Number(r.orders_count),
    grossPaise: Number(r.gross_paise),
    commissionPaise: Number(r.commission_paise),
    convenienceFeePaise: Number(r.convenience_fee_paise),
    gstOnChargesPaise: Number(r.gst_on_charges_paise),
    netPaise: Number(r.net_paise),
    bankName: (r.bank_name as string) ?? null,
    ifscCode: (r.ifsc_code as string) ?? null,
    accountLast4: (r.account_last4 as string) ?? null,
    status: r.status as PayoutStatus,
    provider: r.provider as PayoutProviderName,
    providerRef: (r.provider_ref as string) ?? null,
    failureReason: (r.failure_reason as string) ?? null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

const last4 = (acct: string | null) => (acct ? acct.replace(/\s+/g, "").slice(-4) : null);

/**
 * All cycles that are owed as of today: past cycles whose payout date has
 * arrived, net > 0, and that either have no payout row yet or a `failed` one
 * eligible for retry. Restaurants missing bank details are surfaced as `blocked`
 * (shown in the console but not runnable).
 */
export async function getDuePayouts(): Promise<DuePayout[]> {
  const today = todayIST();

  const restaurants = await query<RestaurantBank>(
    `select id, name, owner_id, bank_name, ifsc_code, bank_account_number, bank_account_last4
     from restaurants
     where coalesce(is_active, true) = true
     order by name`
  );

  // Existing payout rows, keyed by restaurant+cycle, so we skip already-paid
  // cycles and can offer retry on failed ones.
  const existing = await query<{ restaurant_id: string; cycle_start: string; id: string; status: PayoutStatus }>(
    `select restaurant_id, cycle_start::text as cycle_start, id, status from restaurant_payouts`
  );
  const byKey = new Map<string, { id: string; status: PayoutStatus }>();
  for (const e of existing.rows) {
    byKey.set(`${e.restaurant_id}|${e.cycle_start}`, { id: e.id, status: e.status });
  }

  const due: DuePayout[] = [];
  for (const r of restaurants.rows) {
    const cfg = await getFinanceConfig(r.id);
    if (!cfg) continue;
    const { pastCycles } = await getPayoutCycles(cfg);
    for (const cycle of pastCycles) {
      if (cycle.netPayoutPaise <= 0) continue;
      if (cycle.payoutDate > today) continue; // not yet due
      const prior = byKey.get(`${r.id}|${cycle.cycleStart}`);
      // Already handled unless it failed (retryable).
      if (prior && prior.status !== "failed") continue;
      const hasBankDetails = Boolean(r.ifsc_code && r.bank_account_number);
      due.push({
        restaurantId: r.id,
        restaurantName: r.name,
        cycle,
        bankName: r.bank_name,
        ifscCode: r.ifsc_code,
        accountLast4: r.bank_account_last4 ?? last4(r.bank_account_number),
        hasBankDetails,
        existingPayoutId: prior?.id ?? null,
        existingStatus: prior?.status ?? null,
        blocked: !hasBankDetails,
      });
    }
  }
  return due;
}

export type PayoutCycleOrder = {
  id: string;
  createdAt: string;
  orderType: string;
  status: string;
  itemsPaise: number;
  packagingPaise: number;
  grossPaise: number;
};

export type PayoutCycleDetail = {
  restaurantId: string;
  restaurantName: string;
  cycle: PayoutCycle;
  bankName: string | null;
  ifscCode: string | null;
  accountLast4: string | null;
  hasBankDetails: boolean;
  existingStatus: PayoutStatus | null;
  orders: PayoutCycleOrder[];
  ordersGrossPaise: number;   // sum of gross across the listed orders (verify vs cycle.grossPaise)
};

/**
 * Full review payload for ONE restaurant's ONE weekly cycle: every completed
 * order in the window with its amount + the cycle totals, so an admin can
 * verify the orders before paying this restaurant individually.
 */
export async function getPayoutCycleDetail(restaurantId: string, cycleStart: string): Promise<PayoutCycleDetail> {
  const cfg = await getFinanceConfig(restaurantId);
  if (!cfg) throw Object.assign(new Error("Restaurant not found"), { status: 404 });

  const { currentCycle, pastCycles } = await getPayoutCycles(cfg);
  const cycle = [currentCycle, ...pastCycles].find(c => c.cycleStart === cycleStart);
  if (!cycle) throw Object.assign(new Error("No orders in this cycle"), { status: 404 });

  const raw = await getCycleOrders(cfg, cycleStart);
  const orders: PayoutCycleOrder[] = raw.map(o => {
    const items = Number(o.subtotal_paise);
    const pack = Number(o.packaging_paise);
    return {
      id: o.id,
      createdAt: String(o.created_at),
      orderType: o.order_type,
      status: o.status,
      itemsPaise: items,
      packagingPaise: pack,
      grossPaise: items + pack,
    };
  });
  const ordersGrossPaise = orders.reduce((s, o) => s + o.grossPaise, 0);

  const bank = await query<{ bank_name: string | null; ifsc_code: string | null; bank_account_number: string | null; bank_account_last4: string | null }>(
    `select bank_name, ifsc_code, bank_account_number, bank_account_last4 from restaurants where id = $1`,
    [restaurantId]
  );
  const b = bank.rows[0];
  const existing = await query<{ status: PayoutStatus }>(
    `select status from restaurant_payouts where restaurant_id = $1 and cycle_start = $2`,
    [restaurantId, cycleStart]
  );

  return {
    restaurantId,
    restaurantName: cfg.name,
    cycle,
    bankName: b?.bank_name ?? null,
    ifscCode: b?.ifsc_code ?? null,
    accountLast4: b?.bank_account_last4 ?? last4(b?.bank_account_number ?? null),
    hasBankDetails: Boolean(b?.ifsc_code && b?.bank_account_number),
    existingStatus: existing.rows[0]?.status ?? null,
    orders,
    ordersGrossPaise,
  };
}

export type RunBatchResult = {
  ran: number;
  paid: number;
  processing: number;
  failed: number;
  skipped: number;
  results: Array<{ restaurantId: string; cycleStart: string; status: PayoutStatus | "skipped"; reason?: string }>;
};

/**
 * Run the payout batch for the given cycle starts (or all due cycles when
 * omitted). For each due (restaurant, cycle): snapshot amounts + bank details
 * into a payout row, then call the provider. Idempotent via the unique
 * constraint — a restaurant+cycle already paid/processing is skipped.
 */
export async function runPayoutBatch(
  adminUserId: string,
  filter?: { restaurantId: string; cycleStart: string }[]
): Promise<RunBatchResult> {
  const provider = getPayoutProvider();
  const due = await getDuePayouts();

  const wanted = filter && filter.length
    ? due.filter(d => filter.some(f => f.restaurantId === d.restaurantId && f.cycleStart === d.cycle.cycleStart))
    : due;

  const result: RunBatchResult = { ran: 0, paid: 0, processing: 0, failed: 0, skipped: 0, results: [] };

  for (const d of wanted) {
    if (d.blocked) {
      result.skipped++;
      result.results.push({ restaurantId: d.restaurantId, cycleStart: d.cycle.cycleStart, status: "skipped", reason: "Missing bank details" });
      continue;
    }

    // Load the full account number (never surfaced in list responses).
    const bankRow = await query<{ bank_account_number: string | null; bank_name: string | null; ifsc_code: string | null }>(
      `select bank_account_number, bank_name, ifsc_code from restaurants where id = $1`,
      [d.restaurantId]
    );
    const bank = bankRow.rows[0];
    const acctNumber = bank?.bank_account_number ?? null;

    // Upsert the payout row (pending). ON CONFLICT keeps the existing row so a
    // concurrent/duplicate run never creates a second payout for the cycle.
    const upsert = await query<{ id: string; status: PayoutStatus }>(
      `insert into restaurant_payouts (
         restaurant_id, cycle_start, cycle_end, payout_date, orders_count,
         gross_paise, commission_paise, convenience_fee_paise, gst_on_charges_paise, net_paise,
         bank_name, ifsc_code, account_last4, status, provider, initiated_by
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'pending',$14,$15)
       on conflict (restaurant_id, cycle_start) do update
         set status = case when restaurant_payouts.status = 'failed' then 'pending' else restaurant_payouts.status end,
             failure_reason = case when restaurant_payouts.status = 'failed' then null else restaurant_payouts.failure_reason end,
             initiated_by = $15,
             updated_at = now()
       returning id, status`,
      [
        d.restaurantId, d.cycle.cycleStart, d.cycle.cycleEnd, d.cycle.payoutDate, d.cycle.orders,
        d.cycle.grossPaise, d.cycle.commissionPaise, d.cycle.convenienceFeePaise, d.cycle.gstOnChargesPaise, d.cycle.netPayoutPaise,
        bank?.bank_name ?? null, bank?.ifsc_code ?? null, last4(acctNumber), provider.name, adminUserId,
      ]
    );
    const row = upsert.rows[0];

    // If the conflicting row was already paid/processing, don't re-send.
    if (row.status === "paid" || row.status === "processing") {
      result.skipped++;
      result.results.push({ restaurantId: d.restaurantId, cycleStart: d.cycle.cycleStart, status: "skipped", reason: `Already ${row.status}` });
      continue;
    }

    result.ran++;
    try {
      const transfer = await provider.transfer({
        payoutId: row.id,
        amountPaise: d.cycle.netPayoutPaise,
        bankName: bank?.bank_name ?? null,
        ifsc: bank?.ifsc_code ?? null,
        accountNumber: acctNumber,
        beneficiaryName: d.restaurantName,
      });
      await query(
        `update restaurant_payouts set status = $2, provider_ref = $3, failure_reason = null, updated_at = now() where id = $1`,
        [row.id, transfer.status, transfer.providerRef]
      );
      if (transfer.status === "paid") {
        result.paid++;
        await notifyPaid(d.restaurantId, d.cycle.netPayoutPaise, last4(acctNumber));
      } else {
        result.processing++;
      }
      result.results.push({ restaurantId: d.restaurantId, cycleStart: d.cycle.cycleStart, status: transfer.status });
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Transfer failed";
      await query(
        `update restaurant_payouts set status = 'failed', failure_reason = $2, updated_at = now() where id = $1`,
        [row.id, reason]
      );
      result.failed++;
      result.results.push({ restaurantId: d.restaurantId, cycleStart: d.cycle.cycleStart, status: "failed", reason });
    }
  }

  return result;
}

/**
 * Sandbox resolution: move a `processing` payout to paid|failed, exactly like
 * the order-payment simulator resolves a simulated payment. On success stamp a
 * fake UTR and notify the restaurant owner.
 */
export async function simulatePayout(payoutId: string, outcome: "success" | "failure"): Promise<PayoutRow> {
  const cur = await query<{ id: string; status: PayoutStatus; provider: string; net_paise: number; restaurant_id: string; account_last4: string | null }>(
    `select id, status, provider, net_paise, restaurant_id, account_last4 from restaurant_payouts where id = $1`,
    [payoutId]
  );
  const row = cur.rows[0];
  if (!row) throw Object.assign(new Error("Payout not found"), { status: 404 });
  if (row.provider !== "sandbox") throw Object.assign(new Error("This payout is on a live rail — simulation is only available in sandbox mode"), { status: 400 });
  if (row.status !== "processing") throw Object.assign(new Error(`Only a processing payout can be simulated (this one is ${row.status})`), { status: 400 });

  if (outcome === "success") {
    const utr = `UTRSIM${payoutId.replace(/-/g, "").slice(0, 12).toUpperCase()}`;
    await query(`update restaurant_payouts set status = 'paid', provider_ref = $2, updated_at = now() where id = $1`, [payoutId, utr]);
    await notifyPaid(row.restaurant_id, row.net_paise, row.account_last4);
  } else {
    await query(`update restaurant_payouts set status = 'failed', failure_reason = 'Simulated failure', updated_at = now() where id = $1`, [payoutId]);
  }
  return getPayoutById(payoutId);
}

/** Re-run a failed payout through the provider. */
export async function retryPayout(payoutId: string, adminUserId: string): Promise<PayoutRow> {
  const cur = await query<{ status: PayoutStatus; restaurant_id: string; cycle_start: string }>(
    `select status, restaurant_id, cycle_start::text as cycle_start from restaurant_payouts where id = $1`,
    [payoutId]
  );
  const row = cur.rows[0];
  if (!row) throw Object.assign(new Error("Payout not found"), { status: 404 });
  if (row.status !== "failed") throw Object.assign(new Error(`Only a failed payout can be retried (this one is ${row.status})`), { status: 400 });
  await runPayoutBatch(adminUserId, [{ restaurantId: row.restaurant_id, cycleStart: row.cycle_start }]);
  return getPayoutById(payoutId);
}

// Select date columns as ::text so pg returns 'YYYY-MM-DD' strings (not JS Date
// objects, whose String() form is unparseable and breaks cycle-key matching).
const PAYOUT_SELECT =
  `select p.id, p.restaurant_id, p.orders_count,
          p.cycle_start::text as cycle_start, p.cycle_end::text as cycle_end, p.payout_date::text as payout_date,
          p.gross_paise, p.commission_paise, p.convenience_fee_paise, p.gst_on_charges_paise, p.net_paise,
          p.bank_name, p.ifsc_code, p.account_last4, p.status, p.provider, p.provider_ref, p.failure_reason,
          p.created_at, p.updated_at, r.name as restaurant_name
   from restaurant_payouts p join restaurants r on r.id = p.restaurant_id`;

export async function getPayoutById(payoutId: string): Promise<PayoutRow> {
  const r = await query(`${PAYOUT_SELECT} where p.id = $1`, [payoutId]);
  if (!r.rows[0]) throw Object.assign(new Error("Payout not found"), { status: 404 });
  return mapRow(r.rows[0] as Record<string, unknown>);
}

/** Payout history for the admin console. */
export async function listPayouts(limit = 100): Promise<PayoutRow[]> {
  const r = await query(`${PAYOUT_SELECT} order by p.created_at desc limit $1`, [limit]);
  return r.rows.map(row => mapRow(row as Record<string, unknown>));
}

/** Real payout status per cycle for one restaurant, keyed by cycle_start. */
export async function getRestaurantPayoutStatuses(restaurantId: string): Promise<Record<string, { status: PayoutStatus; providerRef: string | null; payoutDate: string }>> {
  const r = await query<{ cycle_start: string; status: PayoutStatus; provider_ref: string | null; payout_date: string }>(
    `select cycle_start::text as cycle_start, status, provider_ref, payout_date::text as payout_date
     from restaurant_payouts where restaurant_id = $1`,
    [restaurantId]
  );
  const out: Record<string, { status: PayoutStatus; providerRef: string | null; payoutDate: string }> = {};
  for (const row of r.rows) {
    out[row.cycle_start] = { status: row.status, providerRef: row.provider_ref, payoutDate: row.payout_date };
  }
  return out;
}

async function notifyPaid(restaurantId: string, netPaise: number, accountLast4: string | null): Promise<void> {
  const owner = await query<{ owner_id: string | null }>(`select owner_id from restaurants where id = $1`, [restaurantId]);
  const ownerId = owner.rows[0]?.owner_id;
  if (!ownerId) return;
  const amount = `₹${(netPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const dest = accountLast4 ? ` to your account ••••${accountLast4}` : "";
  await sendPushToUser(ownerId, "Payout sent", `${amount} has been paid${dest}.`, { type: "payout" }).catch(() => undefined);
}
