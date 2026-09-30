/**
 * KitchenFab full end-to-end API test — OG (customer) + KREW (restaurant,
 * driver, admin, super_admin, delivery_admin) against the live backend.
 *
 * Exercises every role and the core CRUD + lifecycle flows the three apps
 * drive: browse, order lifecycle (create → accept → assign → deliver),
 * sandbox payment + refund → wallet, restaurant menu/driver CRUD, admin
 * users/restaurants/charges/reports, plus authorization negatives.
 *
 * Prereq: fresh migrated + seeded DB and backend running in sandbox mode
 * (no gateway creds). See scripts/e2e/README or the e2e-test-agent skill.
 *
 *   npx ts-node scripts/e2e/run.ts
 */
import { api, check, ok2xx, expectStatus, suite, summarize, mintToken, BASE } from "./framework";
import { USERS, RESTAURANTS, PHONES } from "./seeds";

const ORIGIN = BASE.replace(/\/api\/v1$/, "");

const T = {
  customer: mintToken(USERS.customer, "customer"),
  customer2: mintToken(USERS.customer2, "customer"),
  driver: mintToken(USERS.driver, "driver"),
  restaurant: mintToken(USERS.restaurant, "restaurant"),
  superAdmin: mintToken(USERS.superAdmin, "super_admin"),
  deliveryAdmin: mintToken(USERS.deliveryAdmin, "delivery_admin"),
};
const RID = RESTAURANTS.delhi;
const DATE = { from: "2026-01-01", to: "2026-12-31", effFrom: "2026-07-01" };
const item = (name: string, pricePaise: number) => ({ name, quantity: 1, pricePaise, modifiers: [] });

// The 10-minute auto-cancel deadline is time-based; to test the sweep without
// waiting, backdate auto_cancel_at directly. Only used by the auto-cancel suite.
async function backdateAutoCancel(orderId: string): Promise<boolean> {
  const url = process.env.DATABASE_URL;
  if (!url) return false;
  const { Client } = await import("pg");
  const c = new Client({ connectionString: url });
  try {
    await c.connect();
    await c.query("update orders set auto_cancel_at = now() - interval '1 minute' where id = $1", [orderId]);
    return true;
  } finally {
    await c.end().catch(() => {});
  }
}

// Directly credit a user's wallet (DB-direct, like backdateAutoCancel). Used to
// give a customer enough balance to partially pay an order from the wallet.
async function seedWalletBalance(userId: string, paise: number): Promise<boolean> {
  const url = process.env.DATABASE_URL;
  if (!url) return false;
  const { Client } = await import("pg");
  const c = new Client({ connectionString: url });
  try {
    await c.connect();
    await c.query(`insert into wallet_accounts (user_id) values ($1) on conflict (user_id) do nothing`, [userId]);
    await c.query(`update wallet_accounts set balance_paise = balance_paise + $2, updated_at = now() where user_id = $1`, [userId, paise]);
    return true;
  } finally {
    await c.end().catch(() => {});
  }
}

// Seed a completed order in a PAST weekly cycle + bank details on a restaurant,
// so getDuePayouts() returns a runnable due row. Returns the cycle Monday
// (YYYY-MM-DD) the payout batch will target. DB-direct, like backdateAutoCancel.
async function seedPastCyclePayout(restaurantId: string, customerId: string): Promise<string | null> {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const { Client } = await import("pg");
  const c = new Client({ connectionString: url });
  try {
    await c.connect();
    // Two Mondays ago at noon IST → firmly a past, already-due cycle.
    const r = await c.query<{ cycle_start: string; created_at: string }>(
      `select (date_trunc('week', (now() at time zone 'Asia/Kolkata')) - interval '14 days')::date::text as cycle_start,
              (date_trunc('week', (now() at time zone 'Asia/Kolkata')) - interval '14 days' + interval '12 hours') as created_at`
    );
    const cycleStart = r.rows[0].cycle_start;
    await c.query(
      `update restaurants set bank_name='E2E Bank', ifsc_code='HDFC0001234',
              bank_account_number='000111222333', bank_account_last4='2333' where id=$1`,
      [restaurantId]
    );
    await c.query(
      `insert into orders (restaurant_id, customer_id, status, order_type, subtotal_paise, packaging_paise, total_paise, created_at)
       values ($1, $2, 'delivered', 'delivery', 200000, 2000, 202000, $3)`,
      [restaurantId, customerId, r.rows[0].created_at]
    );
    return cycleStart;
  } catch {
    return null;
  } finally {
    await c.end().catch(() => {});
  }
}

async function main() {
  // ── 1. Health + Auth (OG + KREW share this) ──────────────────────────────
  suite("Health & Auth");
  {
    const res = await fetch(`${ORIGIN}/health`);
    const body = await res.json().catch(() => ({}));
    ok2xx("GET /health", { status: res.status, ok: res.ok, body }, (b: any) => b.ok === true && b.database === "ok");
  }
  {
    // Real OTP flow needs the phone allowlisted; the suite sets PILOT_OTP_PHONES.
    const reqOtp = await api("POST", "/auth/otp/request", { body: { phone: PHONES.customer } });
    const devCode = reqOtp.body?.devCode;
    ok2xx("POST /auth/otp/request returns devCode (pilot)", reqOtp, () => !!devCode);
    if (devCode) {
      const verify = await api("POST", "/auth/otp/verify", { body: { phone: PHONES.customer, code: devCode, role: "customer" } });
      ok2xx("POST /auth/otp/verify issues token", verify, b => !!b.token && b.user?.role === "customer");
    }
    const guest = await api("POST", "/auth/guest", { body: { name: "E2E Guest" } });
    ok2xx("POST /auth/guest issues guest token", guest, b => !!b.token && b.guest === true);
    if (guest.body?.refreshToken) {
      const refresh = await api("POST", "/auth/refresh", { body: { refreshToken: guest.body.refreshToken } });
      ok2xx("POST /auth/refresh rotates token", refresh, b => !!b.token);
    }
  }
  ok2xx("GET /auth/profile (customer)", await api("GET", "/auth/profile", { token: T.customer }));
  ok2xx("PATCH /auth/profile updates name", await api("PATCH", "/auth/profile", { token: T.customer, body: { first_name: "Priya", last_name: "S" } }));

  // ── 2. Customer / OG — browse + favorites + reviews ───────────────────────
  suite("Customer / OG — Discovery");
  ok2xx("GET /restaurants/search", await api("GET", "/restaurants/search?diet=all&sort=distance", { token: T.customer }), b => Array.isArray(b));
  ok2xx("GET /restaurants/trending", await api("GET", "/restaurants/trending", { token: T.customer }));
  ok2xx("GET /restaurants/:id/menu", await api("GET", `/restaurants/${RID}/menu`, { token: T.customer }), b => Array.isArray(b));
  ok2xx("PUT /favorites/:id (add)", await api("PUT", `/favorites/${RID}`, { token: T.customer }), b => b.favorited === true);
  ok2xx("GET /favorites (list)", await api("GET", "/favorites", { token: T.customer }), b => Array.isArray(b) && b.some((r: any) => r.id === RID));
  ok2xx("DELETE /favorites/:id (remove)", await api("DELETE", `/favorites/${RID}`, { token: T.customer }), b => b.favorited === false);
  ok2xx("GET /marketplace/offers", await api("GET", "/marketplace/offers", { token: T.customer }), b => Array.isArray(b));
  ok2xx("POST /marketplace/restaurants/:id/reviews", await api("POST", `/marketplace/restaurants/${RID}/reviews`, { token: T.customer, body: { rating: 5, comment: "E2E great" } }));
  ok2xx("GET /marketplace/restaurants/:id/reviews", await api("GET", `/marketplace/restaurants/${RID}/reviews`, { token: T.customer }), b => Array.isArray(b));

  // ── 3. Full delivery lifecycle (customer → restaurant → driver) ───────────
  suite("Order Lifecycle — Delivery (COD)");
  let o1 = "";
  {
    const create = await api("POST", "/orders", {
      token: T.customer,
      body: {
        restaurantId: RID, orderType: "delivery",
        deliveryAddress: "8/92 Sector 3, Sahibabad", deliveryLat: 28.68, deliveryLng: 77.35,
        items: [item("Masala Dosa", 15000), item("Filter Coffee", 4000)],
      },
    });
    ok2xx("customer POST /orders (create)", create, b => !!b.id && b.totalPaise > 0);
    o1 = create.body?.id;
  }
  if (o1) {
    ok2xx("customer GET /orders/:id", await api("GET", `/orders/${o1}`, { token: T.customer }), b => b.id === o1 && Array.isArray(b.items));
    ok2xx("customer GET /orders (list)", await api("GET", "/orders", { token: T.customer }), b => Array.isArray(b) && b.some((o: any) => o.id === o1));
    ok2xx("restaurant PATCH decision=accepted", await api("PATCH", `/restaurants/orders/${o1}/decision`, { token: T.restaurant, body: { decision: "accepted" } }), b => b.status === "accepted");
    ok2xx("restaurant PATCH update-prep", await api("PATCH", `/restaurants/orders/${o1}/update-prep`, { token: T.restaurant, body: { prepMinutes: 20 } }));
    ok2xx("driver GET /orders/available", await api("GET", "/orders/available", { token: T.driver }), b => Array.isArray(b));
    ok2xx("driver PATCH /orders/:id/assign (accept)", await api("PATCH", `/orders/${o1}/assign`, { token: T.driver }), b => b.driver_id === USERS.driver);
    ok2xx("driver POST /tracking location", await api("POST", `/tracking/orders/${o1}/location`, { token: T.driver, body: { lat: 28.66, lng: 77.36 } }));
    ok2xx("GET /tracking eta", await api("GET", `/tracking/orders/${o1}/eta`, { token: T.customer }));
    ok2xx("driver PATCH status=picked_up", await api("PATCH", `/orders/${o1}/status`, { token: T.driver, body: { status: "picked_up" } }), b => b.status === "picked_up");
    ok2xx("driver PATCH status=out_for_delivery", await api("PATCH", `/orders/${o1}/status`, { token: T.driver, body: { status: "out_for_delivery" } }), b => b.status === "out_for_delivery");
    ok2xx("driver PATCH status=delivered", await api("PATCH", `/orders/${o1}/status`, { token: T.driver, body: { status: "delivered" } }), b => b.status === "delivered");
  }

  // ── 3b. Reorder → checkout snapshot (creates NO order) ────────────────────
  // GET /orders/:id/reorder-items returns cart-ready items + restaurant + charges
  // so the app can rebuild the cart and route through Checkout + payment, instead
  // of the old POST /reorder that silently created an unpaid order.
  suite("Reorder → checkout snapshot");
  if (o1) {
    const before = ((await api("GET", "/orders", { token: T.customer })).body ?? []).length;
    const snap = await api("GET", `/orders/${o1}/reorder-items`, { token: T.customer });
    ok2xx("GET reorder-items returns items + restaurant", snap, b =>
      !!b.restaurantId && Array.isArray(b.items) && b.items.length > 0 &&
      typeof b.items[0].pricePaise === "number" && !!b.charges && !!b.supports);
    const after = ((await api("GET", "/orders", { token: T.customer })).body ?? []).length;
    check("reorder-items creates NO order (order count unchanged)", before === after, `before ${before}, after ${after}`);
    expectStatus("another customer's order → 404 (ownership scoped)", await api("GET", `/orders/${o1}/reorder-items`, { token: T.customer2 }), 404);
    expectStatus("unknown order → 404", await api("GET", "/orders/00000000-0000-0000-0000-000000000000/reorder-items", { token: T.customer }), 404);
  }

  // ── 4. Online payment (sandbox) + refund → wallet ─────────────────────────
  suite("Payment (sandbox) + Refund → Wallet");
  let o2 = "", txn = "";
  {
    const create = await api("POST", "/orders", {
      token: T.customer2,
      body: { restaurantId: RID, orderType: "delivery", deliveryAddress: "A-1 Test Rd", deliveryLat: 28.6, deliveryLng: 77.2, items: [item("Paneer Roll", 18000)] },
    });
    ok2xx("customer2 create order for payment", create, b => !!b.id);
    o2 = create.body?.id;
  }
  const walletBefore = (await api("GET", "/wallet/summary", { token: T.customer2 })).body?.wallet?.balance_paise ?? 0;
  if (o2) {
    const total = (await api("GET", `/orders/${o2}`, { token: T.customer2 })).body?.total_paise;
    const pay = await api("POST", "/payments/create", { token: T.customer2, body: { provider: "razorpay", orderId: o2, amountPaise: total } });
    ok2xx("POST /payments/create (sandbox)", pay, b => b.simulated === true && !!b.transactionId);
    txn = pay.body?.transactionId;
    if (txn) {
      ok2xx("POST /payments/:txn/simulate success", await api("POST", `/payments/${txn}/simulate`, { token: T.customer2, body: { outcome: "success" } }), b => b.status === "success");
      ok2xx("GET /payments/orders/:id/status = success", await api("GET", `/payments/orders/${o2}/status`, { token: T.customer2 }), b => b.state === "success");
    }
    ok2xx("customer2 POST /orders/:id/cancel (refund)", await api("POST", `/orders/${o2}/cancel`, { token: T.customer2, body: { reason: "E2E refund test" } }), b => b.status === "cancelled");
    const after = await api("GET", "/wallet/summary", { token: T.customer2 });
    ok2xx("wallet balance credited by refund", after, b => (b.wallet?.balance_paise ?? 0) > walletBefore);
    ok2xx("wallet 'Earned' total reflects refund", after, b => (b.wallet?.total_earnings_paise ?? 0) > 0);
    ok2xx("GET /wallet/transactions shows refund", await api("GET", "/wallet/transactions", { token: T.customer2 }), b => Array.isArray(b) && b.some((t: any) => t.type === "refund"));
  }

  // ── 4b. Auto-cancel (restaurant didn't accept) refunds paid amount to wallet ─
  // The 10-min auto-cancel is time-based; backdate the deadline via SQL, then run
  // the same sweep the cron runs (POST /orders/auto-cancel shares the exact
  // createRefundForPaidOrder path). Covers delivery/pickup/quick-dine-in.
  suite("Auto-cancel → Wallet refund");
  {
    const create = await api("POST", "/orders", {
      token: T.customer2,
      body: { restaurantId: RID, orderType: "pickup", items: [item("Auto-cancel Combo", 30000)] },
    });
    ok2xx("create paid pickup order (stays 'created')", create, b => !!b.id);
    const o = create.body?.id, total = create.body?.totalPaise;
    if (o) {
      const pay = await api("POST", "/payments/create", { token: T.customer2, body: { provider: "razorpay", orderId: o, amountPaise: total } });
      if (pay.body?.transactionId) await api("POST", `/payments/${pay.body.transactionId}/simulate`, { token: T.customer2, body: { outcome: "success" } });
      const before = (await api("GET", "/wallet/summary", { token: T.customer2 })).body?.wallet?.balance_paise ?? 0;
      const backdated = await backdateAutoCancel(o); // SQL: set auto_cancel_at into the past
      check("backdate auto_cancel_at (setup)", backdated, "needs DATABASE_URL");
      const sweep = await api("POST", "/orders/auto-cancel", { token: T.superAdmin });
      ok2xx("sweep cancels the overdue order", sweep, b => Array.isArray(b.orderIds) && b.orderIds.includes(o));
      const orderAfter = await api("GET", `/orders/${o}`, { token: T.customer2 });
      ok2xx("order is cancelled", orderAfter, b => b.status === "cancelled");
      const walletAfter = (await api("GET", "/wallet/summary", { token: T.customer2 })).body?.wallet?.balance_paise ?? 0;
      check("full paid amount refunded to wallet", walletAfter - before === total, `expected +${total}, got +${walletAfter - before}`);
    }
  }

  // ── 4c. Cancel refunds by payment method ─────────────────────────────────
  // ONLINE (sandbox, no captured payment): the "To pay" balance is treated as
  // prepaid, so a cancel returns the FULL order total (wallet slice via leg 1 +
  // remaining balance via the sandbox leg). CASH (cod/cop/coc): nothing was
  // collected up front, so ONLY the wallet slice comes back — a COD cancel must
  // never mint the uncollected cash portion into the wallet.
  suite("Cancel → refund by payment method");
  {
    const seeded = await seedWalletBalance(USERS.customer2, 40000); // ₹400 to spend across both cases
    check("seed wallet balance (setup)", seeded, "needs DATABASE_URL");
    // Case A: online (razorpay, sandbox) → full total refunded
    const createOnline = await api("POST", "/orders", {
      token: T.customer2,
      body: { restaurantId: RID, orderType: "delivery", deliveryAddress: "A-1 Test Rd", deliveryLat: 28.6, deliveryLng: 77.2, items: [item("Full-Refund Combo", 60000)], walletApplyPaise: 20000, paymentMethod: "razorpay" },
    });
    ok2xx("create ONLINE order, partial wallet, no captured payment", createOnline, b => !!b.id && b.walletAppliedPaise === 20000);
    const oOnline = createOnline.body?.id;
    const totalOnline = createOnline.body?.totalPaise;
    if (oOnline) {
      const before = (await api("GET", "/wallet/summary", { token: T.customer2 })).body?.wallet?.balance_paise ?? 0;
      ok2xx("cancel the online order", await api("POST", `/orders/${oOnline}/cancel`, { token: T.customer2, body: { reason: "E2E full-refund test" } }), b => b.status === "cancelled");
      const after = (await api("GET", "/wallet/summary", { token: T.customer2 })).body?.wallet?.balance_paise ?? 0;
      check("online cancel refunds FULL total", after - before === totalOnline, `expected +${totalOnline}, got +${after - before}`);
      // Idempotent: the refund must not double-credit if the cancel path re-runs.
      await api("POST", `/orders/${oOnline}/cancel`, { token: T.customer2, body: { reason: "re-run" } });
      const after2 = (await api("GET", "/wallet/summary", { token: T.customer2 })).body?.wallet?.balance_paise ?? 0;
      check("refund is idempotent (no double credit)", after2 === after, `balance moved from ${after} to ${after2}`);
    }
    // Case B: COD → only the wallet slice comes back, never the cash portion
    const createCod = await api("POST", "/orders", {
      token: T.customer2,
      body: { restaurantId: RID, orderType: "delivery", deliveryAddress: "A-1 Test Rd", deliveryLat: 28.6, deliveryLng: 77.2, items: [item("COD Thali", 30000)], walletApplyPaise: 15000, paymentMethod: "cod" },
    });
    ok2xx("create COD order with partial wallet spend", createCod, b => !!b.id && b.walletAppliedPaise === 15000);
    const oCod = createCod.body?.id;
    if (oCod) {
      const before = (await api("GET", "/wallet/summary", { token: T.customer2 })).body?.wallet?.balance_paise ?? 0;
      ok2xx("cancel the COD order", await api("POST", `/orders/${oCod}/cancel`, { token: T.customer2, body: { reason: "E2E COD cancel" } }), b => b.status === "cancelled");
      const after = (await api("GET", "/wallet/summary", { token: T.customer2 })).body?.wallet?.balance_paise ?? 0;
      check("COD cancel refunds ONLY the wallet slice (₹150, not the total)", after - before === 15000, `expected +15000, got +${after - before}`);
    }
  }

  // ── 5. Restaurant / KREW — menu + drivers + profile CRUD ──────────────────
  suite("Restaurant / KREW — CRUD");
  ok2xx("GET /restaurants/mine", await api("GET", "/restaurants/mine", { token: T.restaurant }), b => Array.isArray(b) && b.length > 0);
  let menuItemId = "";
  {
    const created = await api("POST", `/restaurants/${RID}/menu`, { token: T.restaurant, body: { name: "E2E Test Thali", pricePaise: 22000, isVeg: true, description: "test" } });
    ok2xx("POST menu item (create)", created, b => !!b.id);
    menuItemId = created.body?.id;
  }
  if (menuItemId) {
    ok2xx("PATCH menu item (update)", await api("PATCH", `/restaurants/menu/${menuItemId}`, { token: T.restaurant, body: { pricePaise: 25000, isAvailable: false } }));
    ok2xx("DELETE menu item", await api("DELETE", `/restaurants/menu/${menuItemId}`, { token: T.restaurant }), b => b.deleted === true);
  }
  let addedDriverId = "";
  {
    const add = await api("POST", "/restaurants/mine/drivers", { token: T.restaurant, body: { phone: "9995551234", name: "E2E Driver" } });
    ok2xx("POST mine/drivers (add)", add, b => !!b.id);
    addedDriverId = add.body?.id;
  }
  if (addedDriverId) {
    ok2xx("GET mine/drivers", await api("GET", "/restaurants/mine/drivers", { token: T.restaurant }), b => Array.isArray(b));
    ok2xx("PATCH mine/drivers/:id/approve", await api("PATCH", `/restaurants/mine/drivers/${addedDriverId}/approve`, { token: T.restaurant, body: { approved: true } }));
    ok2xx("DELETE mine/drivers/:id", await api("DELETE", `/restaurants/mine/drivers/${addedDriverId}`, { token: T.restaurant }), b => b.removed === true);
  }
  ok2xx("PATCH mine/active toggle", await api("PATCH", "/restaurants/mine/active", { token: T.restaurant, body: { isActive: true } }), b => b.isActive === true);
  ok2xx("PATCH mine/order-types", await api("PATCH", "/restaurants/mine/order-types", { token: T.restaurant, body: { supportsDelivery: true, supportsPickup: true } }));
  ok2xx("GET restaurant earnings", await api("GET", `/restaurants/${RID}/earnings`, { token: T.restaurant }));
  ok2xx("GET restaurant finance payouts", await api("GET", `/restaurants/${RID}/finance/payouts`, { token: T.restaurant }));
  ok2xx("GET restaurant finance invoices", await api("GET", `/restaurants/${RID}/finance/invoices`, { token: T.restaurant }));

  // ── 6. Driver / KREW — onboarding + wallet ────────────────────────────────
  suite("Driver / KREW");
  ok2xx("GET /driver-onboarding/mine", await api("GET", "/driver-onboarding/mine", { token: T.driver }));
  ok2xx("GET /wallet/summary (driver)", await api("GET", "/wallet/summary", { token: T.driver }));
  ok2xx("GET /marketplace/driver-incentives (driver)", await api("GET", "/marketplace/driver-incentives", { token: T.driver }), b => Array.isArray(b));

  // ── 7. Admin / Super Admin / KREW web ─────────────────────────────────────
  suite("Admin / Super Admin / KREW web");
  ok2xx("GET /admin/dashboard", await api("GET", "/admin/dashboard", { token: T.superAdmin }), b => typeof b.users === "number");
  ok2xx("GET /admin/users", await api("GET", "/admin/users?page=1&limit=10", { token: T.superAdmin }), b => Array.isArray(b.items));
  ok2xx("GET /admin/orders", await api("GET", "/admin/orders?page=1&limit=10", { token: T.superAdmin }), b => Array.isArray(b.items));
  ok2xx("GET /admin/analytics", await api("GET", "/admin/analytics", { token: T.superAdmin }));
  ok2xx("GET /admin/payment-reports", await api("GET", "/admin/payment-reports", { token: T.superAdmin }), b => Array.isArray(b));
  ok2xx("GET /admin/restaurants", await api("GET", "/admin/restaurants", { token: T.superAdmin }));
  // User role change + ban round-trip on customer3
  ok2xx("PATCH /admin/users/:id/ban=true", await api("PATCH", `/admin/users/${USERS.customer3}/ban`, { token: T.superAdmin, body: { banned: true } }), b => b.is_banned === true);
  // Ban is actually enforced at login, not just a flag: fetch a valid OTP for the
  // banned user, then confirm verify is rejected with 403 (not a 401 for bad code).
  {
    const code = (await api("POST", "/auth/otp/request", { body: { phone: "9999000008" } })).body?.devCode;
    check("banned user got a valid devCode (setup)", !!code, "no devCode — check PILOT_OTP_PHONES");
    if (code) expectStatus("banned user OTP verify → 403 (enforced)", await api("POST", "/auth/otp/verify", { body: { phone: "9999000008", code, role: "customer" } }), 403);
  }
  ok2xx("PATCH /admin/users/:id/ban=false (unban clears flag)", await api("PATCH", `/admin/users/${USERS.customer3}/ban`, { token: T.superAdmin, body: { banned: false } }), b => b.is_banned === false);
  // Charges CRUD
  let chargeId = "";
  {
    const c = await api("POST", "/admin/charges", { token: T.superAdmin, body: { restaurantId: RID, chargeType: "packaging", value: 2500, effectiveFrom: DATE.effFrom } });
    ok2xx("POST /admin/charges (create)", c, b => !!b.id);
    chargeId = c.body?.id;
  }
  ok2xx("GET /admin/charges/:restaurantId", await api("GET", `/admin/charges/${RID}`, { token: T.superAdmin }), b => !!b.effective);
  if (chargeId) ok2xx("DELETE /admin/charges/:id", await api("DELETE", `/admin/charges/${chargeId}`, { token: T.superAdmin }), b => b.deleted === true);
  // Offer create
  ok2xx("POST /marketplace/offers (create)", await api("POST", "/marketplace/offers", { token: T.superAdmin, body: { code: `E2E${Date.now() % 100000}`, title: "E2E Offer", discountType: "flat", discountValue: 5000, minOrderPaise: 20000 } }));
  // Reports (Financials → Reports, incl. the new Refund Statement)
  suite("Admin Reports (Financials)");
  const rq = `?from=${DATE.from}&to=${DATE.to}`;
  for (const rep of ["gst-output", "order-statement", "nine-five-register", "tds", "settlements", "cash-reconciliation", "refund-statement"]) {
    ok2xx(`GET /reports/${rep}`, await api("GET", `/reports/${rep}${rq}`, { token: T.superAdmin }), b => Array.isArray(b.rows));
  }
  ok2xx("GET /reports/financial-summary", await api("GET", `/reports/financial-summary${rq}`, { token: T.superAdmin }));
  ok2xx("GET /reports/restaurant-invoices", await api("GET", `/reports/restaurant-invoices?month=2026-07`, { token: T.superAdmin }), b => Array.isArray(b.rows));
  ok2xx("GET /reports/order-statement?format=csv", await api("GET", `/reports/order-statement${rq}&format=csv`, { token: T.superAdmin }));

  // ── 8. Delivery Admin / KREW web ──────────────────────────────────────────
  suite("Delivery Admin / KREW web");
  ok2xx("GET /delivery-admin/drivers", await api("GET", "/delivery-admin/drivers", { token: T.deliveryAdmin }), b => Array.isArray(b));
  ok2xx("GET /delivery-admin/orders", await api("GET", "/delivery-admin/orders", { token: T.deliveryAdmin }), b => Array.isArray(b));
  ok2xx("POST /marketplace/driver-incentives (create)", await api("POST", "/marketplace/driver-incentives", { token: T.deliveryAdmin, body: { title: "E2E Incentive", targetDeliveries: 10, rewardPaise: 30000 } }));

  // ── 8b. Weekly restaurant payouts (OG bank → restaurant bank, sandbox) ────
  suite("Restaurant Payouts (sandbox)");
  {
    const RID_P = RESTAURANTS.gurgaon;
    const cycleStart = await seedPastCyclePayout(RID_P, USERS.customer2);
    check("seeded past-cycle completed order + bank details", !!cycleStart, cycleStart ?? "no DATABASE_URL");

    if (cycleStart) {
      // The seeded cycle shows up as due, with bank details (not blocked).
      const due = await api("GET", "/reports/payouts/due", { token: T.superAdmin });
      const mine = (due.body?.due ?? []).filter((d: any) => d.restaurantId === RID_P && d.cycle.cycleStart === cycleStart);
      ok2xx("GET /reports/payouts/due lists seeded cycle", due, () => mine.length === 1 && mine[0].blocked === false && mine[0].cycle.netPayoutPaise > 0);

      // Per-restaurant review: the cycle's completed orders + totals, verified
      // before paying. The seeded order (gross 202000) must appear.
      const detail = await api("GET", `/reports/payouts/cycle?restaurantId=${RID_P}&cycleStart=${cycleStart}`, { token: T.superAdmin });
      ok2xx("GET /reports/payouts/cycle → orders + total for review", detail, b =>
        Array.isArray(b.orders) && b.orders.length === 1 && b.ordersGrossPaise === 202000 && b.cycle.netPayoutPaise > 0 && b.hasBankDetails === true);

      // Run for just this one restaurant/cycle → sandbox returns processing.
      const run1 = await api("POST", "/reports/payouts/run", { token: T.superAdmin, body: { cycles: [{ restaurantId: RID_P, cycleStart }] } });
      ok2xx("POST /reports/payouts/run → processing", run1, b => b.ran === 1 && b.processing === 1 && b.failed === 0);

      // Idempotency: once processing, the cycle is no longer "due", so a second
      // run finds nothing to send (ran=0) — no double-payment.
      const run2 = await api("POST", "/reports/payouts/run", { token: T.superAdmin, body: { cycles: [{ restaurantId: RID_P, cycleStart }] } });
      ok2xx("POST /reports/payouts/run again → nothing due (idempotent)", run2, b => b.ran === 0 && b.processing === 0 && b.paid === 0);

      // Find the processing payout in history.
      const hist1 = await api("GET", "/reports/payouts", { token: T.superAdmin });
      const payout = (hist1.body?.payouts ?? []).find((p: any) => p.restaurantId === RID_P && p.cycleStart === cycleStart);
      check("payout appears in history as processing", !!payout && payout.status === "processing", payout?.status);

      if (payout) {
        // Simulate failure → status failed.
        const fail = await api("POST", `/reports/payouts/${payout.id}/simulate`, { token: T.superAdmin, body: { outcome: "failure" } });
        ok2xx("POST /payouts/:id/simulate failure → failed", fail, b => b.status === "failed");

        // A failed payout is retryable (re-runs the provider → processing again).
        const retry = await api("POST", `/reports/payouts/${payout.id}/retry`, { token: T.superAdmin });
        ok2xx("POST /payouts/:id/retry → processing", retry, b => b.status === "processing");

        // Simulate success → paid, with a UTR stamped.
        const paid = await api("POST", `/reports/payouts/${payout.id}/simulate`, { token: T.superAdmin, body: { outcome: "success" } });
        ok2xx("POST /payouts/:id/simulate success → paid + UTR", paid, b => b.status === "paid" && !!b.providerRef);

        // The restaurant's own finance screen now reflects the REAL paid status + UTR.
        const rfin = await api("GET", `/restaurants/${RID_P}/finance/payouts`, { token: T.superAdmin });
        const past = (rfin.body?.pastCycles ?? []).find((cc: any) => cc.cycleStart === cycleStart);
        ok2xx("restaurant finance shows real paid status + UTR", rfin, () => !!past && past.payoutStatus === "paid" && !!past.payoutRef);

        // A paid payout can no longer be simulated.
        expectStatus("simulate a paid payout → 400", await api("POST", `/reports/payouts/${payout.id}/simulate`, { token: T.superAdmin, body: { outcome: "success" } }), 400);
      }

      // RBAC: restaurant role cannot run payouts.
      expectStatus("restaurant → POST /reports/payouts/run → 403", await api("POST", "/reports/payouts/run", { token: T.restaurant, body: {} }), 403);
    }
  }

  // ── 9. Authorization negatives (RBAC) ─────────────────────────────────────
  suite("Authorization (RBAC negatives)");
  expectStatus("unauth GET /orders → 401", await api("GET", "/orders"), 401);
  expectStatus("customer → GET /admin/dashboard → 403", await api("GET", "/admin/dashboard", { token: T.customer }), 403);
  expectStatus("driver → POST /marketplace/offers → 403", await api("POST", "/marketplace/offers", { token: T.driver, body: { code: "X", title: "x", discountType: "flat", discountValue: 1 } }), 403);
  expectStatus("customer → PATCH /admin/users/:id/role → 403", await api("PATCH", `/admin/users/${USERS.customer3}/role`, { token: T.customer, body: { role: "admin" } }), 403);
  expectStatus("restaurant → GET /reports/gst-output → 403", await api("GET", `/reports/gst-output${rq}`, { token: T.restaurant }), 403);

  // ── 10. Account deletion (privacy policy / Play Store) ────────────────────
  // ── Regression guards for three bugs found by the role agents on 2026-09-14 ──
  // All three were live while this suite reported 117/117, because they sat in
  // its coverage gaps. Keep them here so they cannot come back silently.
  suite("Regression: reject refunds, tenant isolation, status transitions");
  {
    const RID2 = RESTAURANTS.gurgaon;   // separate lane from the lifecycle suites

    // (1) A restaurant rejecting a PREPAID order must refund it. This is the
    // path KREW's Reject button calls; it used to cancel without refunding, so
    // the customer simply lost the money.
    const mk = await api("POST", "/orders", {
      token: T.customer2,
      body: { restaurantId: RID2, orderType: "delivery", deliveryAddress: "B-2 Regression Rd", items: [item("Reject Test Bowl", 22000)] },
    });
    const rid = mk.body?.id, rtotal = mk.body?.totalPaise;
    if (rid) {
      const pay = await api("POST", "/payments/create", { token: T.customer2, body: { provider: "razorpay", orderId: rid, amountPaise: rtotal } });
      if (pay.body?.transactionId) await api("POST", `/payments/${pay.body.transactionId}/simulate`, { token: T.customer2, body: { outcome: "success" } });
      const before = (await api("GET", "/wallet/summary", { token: T.customer2 })).body?.wallet?.balance_paise ?? 0;
      ok2xx("restaurant decision=cancelled on a prepaid order", await api("PATCH", `/restaurants/orders/${rid}/decision`, { token: T.restaurant, body: { decision: "cancelled" } }), b => b.status === "cancelled");
      const after = (await api("GET", "/wallet/summary", { token: T.customer2 })).body?.wallet?.balance_paise ?? 0;
      check("reject REFUNDS the prepaid amount to the wallet", after - before === rtotal, `expected +${rtotal}, got +${after - before}`);
      const detail = await api("GET", `/orders/${rid}`, { token: T.customer2 });
      check("reject records cancellation metadata", !!detail.body?.cancellation_reason && !!detail.body?.cancelled_by && !!detail.body?.cancelled_at,
        `reason=${detail.body?.cancellation_reason} by=${detail.body?.cancelled_by} at=${detail.body?.cancelled_at}`);
    }
    // A decision on someone else's order must 404, not 200-with-empty-body.
    const foreignOrder = (await api("POST", "/orders", {
      token: T.customer, body: { restaurantId: RID2, orderType: "delivery", deliveryAddress: "C-3 Foreign Rd", items: [item("Foreign Bowl", 15000)] },
    })).body?.id;
    if (foreignOrder) {
      expectStatus("decision by a non-owner → 404", await api("PATCH", `/restaurants/orders/${foreignOrder}/decision`, { token: mintToken(USERS.customer3, "restaurant"), body: { decision: "cancelled" } }), 404);
    }

    // (2) Tenant isolation: a restaurant token must not read another
    // restaurant's orders (which carry customer name/phone/address) or earnings.
    const outsider = mintToken(USERS.customer3, "restaurant");
    expectStatus("outsider GET /:restaurantId/orders → 403", await api("GET", `/restaurants/${RID2}/orders`, { token: outsider }), 403);
    expectStatus("outsider GET /:restaurantId/orders?history → 403", await api("GET", `/restaurants/${RID2}/orders?history=true`, { token: outsider }), 403);
    expectStatus("outsider GET /:restaurantId/earnings → 403", await api("GET", `/restaurants/${RID2}/earnings`, { token: outsider }), 403);
    ok2xx("owner still reads own orders", await api("GET", `/restaurants/${RID2}/orders`, { token: T.restaurant }), b => Array.isArray(b) || Array.isArray(b?.orders));
    ok2xx("owner still reads own earnings", await api("GET", `/restaurants/${RID2}/earnings`, { token: T.restaurant }), b => b.gross_paise !== undefined);
    ok2xx("admin bypass on earnings preserved", await api("GET", `/restaurants/${RID2}/earnings`, { token: T.superAdmin }), b => b.gross_paise !== undefined);

    // (3) Status transitions: `delivered` must be unreachable without pickup,
    // terminal states are final, and a driver cannot cancel via /status.
    const flow = (await api("POST", "/orders", {
      token: T.customer2, body: { restaurantId: RID2, orderType: "delivery", deliveryAddress: "D-4 Flow Rd", items: [item("Flow Bowl", 19000)] },
    })).body?.id;
    if (flow) {
      expectStatus("created → delivered refused", await api("PATCH", `/orders/${flow}/status`, { token: T.restaurant, body: { status: "delivered" } }), 409);
      ok2xx("restaurant accepts", await api("PATCH", `/restaurants/orders/${flow}/decision`, { token: T.restaurant, body: { decision: "accepted" } }), b => b.status === "accepted");
      ok2xx("driver claims the order", await api("PATCH", `/orders/${flow}/assign`, { token: T.driver }), b => !!b.driver_id);
      expectStatus("accepted → delivered (no pickup) refused", await api("PATCH", `/orders/${flow}/status`, { token: T.driver, body: { status: "delivered" } }), 409);
      expectStatus("driver cannot cancel via /status", await api("PATCH", `/orders/${flow}/status`, { token: T.driver, body: { status: "cancelled" } }), 403);
      ok2xx("driver picked_up", await api("PATCH", `/orders/${flow}/status`, { token: T.driver, body: { status: "picked_up" } }), b => b.status === "picked_up");
      expectStatus("re-claiming an in-flight order refused", await api("PATCH", `/orders/${flow}/assign`, { token: T.driver }), 409);
      ok2xx("driver delivered", await api("PATCH", `/orders/${flow}/status`, { token: T.driver, body: { status: "delivered" } }), b => b.status === "delivered");
      ok2xx("re-sending delivered is idempotent", await api("PATCH", `/orders/${flow}/status`, { token: T.driver, body: { status: "delivered" } }), b => b.status === "delivered");
      expectStatus("delivered → preparing refused", await api("PATCH", `/orders/${flow}/status`, { token: T.driver, body: { status: "preparing" } }), 409);
      expectStatus("delivered → cancelled refused", await api("PATCH", `/orders/${flow}/status`, { token: T.restaurant, body: { status: "cancelled" } }), 409);
      expectStatus("rejecting a delivered order refused", await api("PATCH", `/restaurants/orders/${flow}/decision`, { token: T.restaurant, body: { decision: "cancelled" } }), 409);
    }
  }

  // Runs LAST — it permanently anonymizes customer3, which earlier suites use
  // for the admin ban round-trip. Deletion nulls PII, keeps order rows, wipes
  // tokens/favorites, and can never run twice.
  suite("Account deletion (privacy)");
  {
    const c3 = mintToken(USERS.customer3, "customer");
    expectStatus("restaurant → DELETE /auth/account → 400 (support flow)", await api("DELETE", "/auth/account", { token: T.restaurant }), 400);
    ok2xx("customer DELETE /auth/account", await api("DELETE", "/auth/account", { token: c3 }), b => b.deleted === true);
    ok2xx("profile is anonymized (name redacted, phone/email null)", await api("GET", "/auth/profile", { token: c3 }), b =>
      b.name === "Deleted User" && b.phone === null && b.email === null && b.default_address === null);
    expectStatus("second delete → 404 (already deleted)", await api("DELETE", "/auth/account", { token: c3 }), 404);
    // A deleted user's phone can no longer receive login OTPs (phone is nulled,
    // so OTP verify creates a brand-new account rather than resurrecting).
    const code = (await api("POST", "/auth/otp/request", { body: { phone: "9999000008" } })).body?.devCode;
    if (code) {
      const verify = await api("POST", "/auth/otp/verify", { body: { phone: "9999000008", code, role: "customer" } });
      ok2xx("re-login with same phone creates a FRESH account", verify, b => !!b.user?.id && b.user.id !== USERS.customer3);
    }
  }

  const failed = summarize();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => { console.error("E2E runner crashed:", e); process.exit(2); });
