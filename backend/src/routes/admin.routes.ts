import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../auth";
import { query } from "../db";
import { resolveCharges, listChargeConfigs, DEFAULT_CHARGES } from "../services/charge-config.service";

export const adminRoutes = Router();

adminRoutes.use(requireAuth, requireRole("admin", "super_admin"));

adminRoutes.get("/dashboard", async (_req, res, next) => {
  try {
    const [users, orders, revenue, payments, recentOrders] = await Promise.all([
      query<{ count: string }>("select count(*) from users"),
      query<{ status: string; count: string }>("select status, count(*) from orders group by status order by status"),
      query<{ total_paise: string | null }>("select coalesce(sum(total_paise), 0) as total_paise from orders where status <> 'cancelled'"),
      query<{ provider: string; status: string; count: string }>(
        "select provider, status, count(*) from payments group by provider, status order by provider, status"
      ),
      query<{ id: string; status: string; total_paise: number; created_at: string; restaurant_name: string; customer_name: string | null; customer_phone: string | null }>(
        `select o.id, o.status, o.total_paise, o.created_at, o.order_type, r.name as restaurant_name,
                coalesce(u.name, u.first_name, u.phone) as customer_name,
                u.phone as customer_phone
         from orders o
         left join restaurants r on r.id = o.restaurant_id
         left join users u on u.id = o.customer_id
         order by o.created_at desc
         limit 20`
      )
    ]);

    res.json({
      users: Number(users.rows[0]?.count ?? 0),
      ordersByStatus: orders.rows.map(row => ({ status: row.status, count: Number(row.count) })),
      revenuePaise: Number(revenue.rows[0]?.total_paise ?? 0),
      payments: payments.rows.map(row => ({
        provider: row.provider,
        status: row.status,
        count: Number(row.count)
      })),
      recentOrders: recentOrders.rows
    });
  } catch (error) {
    next(error);
  }
});

adminRoutes.get("/orders", requireRole("admin", "super_admin"), async (req, res, next) => {
  try {
    const page   = Math.max(1, Number(req.query.page)  || 1);
    const limit  = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const offset = (page - 1) * limit;
    const userId    = req.query.userId as string | undefined;
    const search    = (req.query.search    as string | undefined)?.trim();
    const status    = (req.query.status    as string | undefined)?.trim();
    const orderType = (req.query.orderType as string | undefined)?.trim();
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (userId) {
      params.push(userId);
      conditions.push(`o.customer_id = $${params.length}`);
    } else if (search) {
      params.push(search, `%${search}%`);
      conditions.push(`(o.id::text = $${params.length - 1} or r.name ilike $${params.length})`);
    }
    if (status && status !== "all") {
      params.push(status);
      conditions.push(`o.status = $${params.length}`);
    }
    if (orderType && orderType !== "all") {
      params.push(orderType);
      conditions.push(`o.order_type = $${params.length}`);
    }
    const whereClause = conditions.length > 0 ? `where ${conditions.join(" and ")}` : "";
    const baseQuery = `from orders o
       left join restaurants r on r.id = o.restaurant_id
       left join users u on u.id = o.customer_id
       left join users d on d.id = o.driver_id
       ${whereClause}`;
    const [countResult, dataResult] = await Promise.all([
      query(`select count(*) ${baseQuery}`, params),
      query(
        `select o.*, r.name as restaurant_name,
                coalesce(u.name, nullif(trim(coalesce(u.first_name,'') || ' ' || coalesce(u.last_name,'')), '')) as customer_name,
                u.phone as customer_phone, d.phone as driver_phone
         ${baseQuery}
         order by o.created_at desc
         limit $${params.length + 1} offset $${params.length + 2}`,
        [...params, limit, offset]
      ),
    ]);
    const total = Number(countResult.rows[0]?.count ?? 0);
    res.json({ items: dataResult.rows, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (error) {
    next(error);
  }
});

adminRoutes.get("/users", requireRole("admin", "super_admin"), async (req, res, next) => {
  try {
    const page   = Math.max(1, Number(req.query.page)  || 1);
    const limit  = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const offset = (page - 1) * limit;
    const search = (req.query.search as string | undefined)?.trim();
    const params: unknown[] = [];
    const whereClause = search
      ? (params.push(`%${search}%`, search), `where name ilike $1 or phone ilike $1 or email ilike $1 or id::text = $2`)
      : "";
    const [countResult, dataResult] = await Promise.all([
      query(`select count(*) from users ${whereClause}`, params),
      query(
        `select id, phone, email, name, role, is_banned, created_at, updated_at
         from users ${whereClause}
         order by created_at desc
         limit $${params.length + 1} offset $${params.length + 2}`,
        [...params, limit, offset]
      ),
    ]);
    const total = Number(countResult.rows[0]?.count ?? 0);
    res.json({ items: dataResult.rows, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (error) {
    next(error);
  }
});

adminRoutes.patch("/users/:id/role", requireRole("super_admin"), async (req, res, next) => {
  try {
    const role = String(req.body.role);
    const result = await query(
      `update users set role = $1::user_role, updated_at = now()
       where id = $2 and role != 'super_admin'
       returning id, phone, email, name, role, is_banned`,
      [role, req.params.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "User not found or is protected" });
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

adminRoutes.patch("/users/:id/ban", requireRole("super_admin"), async (req, res, next) => {
  try {
    const banned = Boolean(req.body.banned);
    const result = await query(
      `update users set is_banned = $1, updated_at = now()
       where id = $2
       returning id, phone, email, name, role, is_banned`,
      [banned, req.params.id]
    );
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

adminRoutes.get("/restaurants", requireRole("admin", "super_admin"), async (req, res, next) => {
  try {
    const page   = Math.max(1, Number(req.query.page)  || 1);
    const limit  = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const offset = (page - 1) * limit;
    const search = (req.query.search as string | undefined)?.trim();
    const params: unknown[] = [];
    const whereClause = search
      ? (params.push(`%${search}%`), `where r.name ilike $1 or r.address ilike $1 or r.approval_status ilike $1`)
      : "";
    const baseQuery = `from restaurants r left join users u on u.id = r.owner_id ${whereClause}`;
    const [countResult, dataResult] = await Promise.all([
      query(`select count(*) ${baseQuery}`, params),
      query(
        `select r.id, r.name, r.address, r.approval_status, r.rejection_reason, r.is_active, r.cuisine_type, r.created_at,
                r.supports_delivery, r.supports_pickup, r.supports_dine_in, r.supports_quick_dine_in,
                u.phone as owner_phone, u.email as owner_email
         ${baseQuery}
         order by r.created_at desc
         limit $${params.length + 1} offset $${params.length + 2}`,
        [...params, limit, offset]
      ),
    ]);
    const total = Number(countResult.rows[0]?.count ?? 0);
    res.json({ items: dataResult.rows, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (error) {
    next(error);
  }
});

adminRoutes.patch("/restaurants/:id/approval", requireRole("super_admin"), async (req, res, next) => {
  try {
    const status = String(req.body.status);
    if (!["approved", "rejected", "pending"].includes(status)) {
      return res.status(400).json({ error: "Invalid restaurant approval status" });
    }
    const rejectionReason = status === "rejected" ? (req.body.rejectionReason ?? null) : null;

    const result = await query(
      `update restaurants
       set approval_status = $1::text,
           rejection_reason = $3,
           onboarding_status = case
             when $1::text = 'approved' then 'approved'
             when $1::text = 'rejected' then 'rejected'
             else onboarding_status
           end
       where id = $2
       returning id, name, address, approval_status, rejection_reason`,
      [status, req.params.id, rejectionReason]
    );
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

adminRoutes.patch("/restaurants/:id/offboard", requireRole("super_admin"), async (req, res, next) => {
  try {
    const result = await query(
      `update restaurants set is_active = false, updated_at = now()
       where id = $1
       returning id, name, address, approval_status, rejection_reason, is_active`,
      [req.params.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Restaurant not found" });
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

// Admin edits the order types of ANY restaurant by id (the /restaurants/mine
// version keys off the owner's JWT and can't target another restaurant). Mirrors
// its "at least one type must remain enabled" guard.
adminRoutes.patch("/restaurants/:id/order-types", requireRole("admin", "super_admin"), async (req, res, next) => {
  try {
    const body = z.object({
      supportsDelivery: z.boolean().optional(),
      supportsPickup: z.boolean().optional(),
      supportsDineIn: z.boolean().optional(),
      supportsQuickDineIn: z.boolean().optional(),
    }).parse(req.body);

    const current = await query<{
      id: string; supports_delivery: boolean; supports_pickup: boolean;
      supports_dine_in: boolean; supports_quick_dine_in: boolean;
    }>(
      `select id, supports_delivery, supports_pickup, supports_dine_in, supports_quick_dine_in
       from restaurants where id = $1`,
      [req.params.id]
    );
    if (!current.rows[0]) return res.status(404).json({ error: "Restaurant not found" });

    const next_ = {
      supports_delivery: body.supportsDelivery ?? current.rows[0].supports_delivery,
      supports_pickup: body.supportsPickup ?? current.rows[0].supports_pickup,
      supports_dine_in: body.supportsDineIn ?? current.rows[0].supports_dine_in,
      supports_quick_dine_in: body.supportsQuickDineIn ?? current.rows[0].supports_quick_dine_in,
    };
    if (!next_.supports_delivery && !next_.supports_pickup && !next_.supports_dine_in && !next_.supports_quick_dine_in) {
      return res.status(400).json({ error: "At least one order type must remain enabled" });
    }

    const result = await query(
      `update restaurants set
         supports_delivery = $1, supports_pickup = $2, supports_dine_in = $3, supports_quick_dine_in = $4,
         updated_at = now()
       where id = $5
       returning id, supports_delivery, supports_pickup, supports_dine_in, supports_quick_dine_in`,
      [next_.supports_delivery, next_.supports_pickup, next_.supports_dine_in, next_.supports_quick_dine_in, req.params.id]
    );
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

adminRoutes.get("/payment-reports", requireRole("admin", "super_admin"), async (_req, res, next) => {
  try {
    const result = await query(
      `select provider, status, count(*) as transactions, coalesce(sum(amount_paise), 0) as amount_paise
       from payments
       group by provider, status
       order by provider, status`
    );
    res.json(result.rows.map(row => ({
      ...row,
      transactions: Number(row.transactions),
      amount_paise: Number(row.amount_paise)
    })));
  } catch (error) {
    next(error);
  }
});

adminRoutes.get("/analytics", requireRole("admin", "super_admin"), async (_req, res, next) => {
  try {
    const [dailyOrders, topRestaurants, driverStats] = await Promise.all([
      query<{ day: string; orders: string; revenue_paise: string }>(
        `select date_trunc('day', created_at) as day, count(*) as orders, coalesce(sum(total_paise), 0) as revenue_paise
         from orders
         group by day
         order by day desc
         limit 30`
      ),
      query<{ name: string; orders: string; revenue_paise: string }>(
        `select r.name, count(o.id) as orders, coalesce(sum(o.total_paise), 0) as revenue_paise
         from restaurants r
         left join orders o on o.restaurant_id = r.id
         group by r.id, r.name
         order by revenue_paise desc
         limit 10`
      ),
      query<{ id: string; phone: string; deliveries: string }>(
        `select d.id, d.phone, count(o.id) as deliveries
         from users d
         left join orders o on o.driver_id = d.id and o.status = 'delivered'
         where d.role = 'driver'
         group by d.id, d.phone
         order by deliveries desc
         limit 10`
      )
    ]);

    res.json({
      dailyOrders: dailyOrders.rows,
      topRestaurants: topRestaurants.rows,
      driverStats: driverStats.rows
    });
  } catch (error) {
    next(error);
  }
});

// ── Charges maintenance (per-restaurant, date-effective) ────────────────────
// Admins configure GST, packaging, delivery and platform fees per restaurant
// with effective_from/effective_to windows. The pricing engine resolves the
// window covering today; DEFAULT_CHARGES applies where no row exists.

const CHARGE_TYPES = ["gst_food", "gst_services", "packaging", "delivery_fee", "platform_fee"] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

adminRoutes.get("/charges/:restaurantId", async (req, res, next) => {
  try {
    const restaurantId = z.string().uuid().parse(req.params.restaurantId);
    const [effective, configs, restaurant] = await Promise.all([
      resolveCharges(restaurantId),
      listChargeConfigs(restaurantId),
      query<{ id: string; name: string }>("select id, name from restaurants where id = $1", [restaurantId]),
    ]);
    if (!restaurant.rows[0]) return res.status(404).json({ error: "Restaurant not found" });
    res.json({ restaurant: restaurant.rows[0], effective, configs, defaults: DEFAULT_CHARGES });
  } catch (error) {
    next(error);
  }
});

adminRoutes.post("/charges", async (req, res, next) => {
  try {
    const body = z.object({
      restaurantId: z.string().uuid(),
      chargeType: z.enum(CHARGE_TYPES),
      value: z.number().nonnegative(),          // percent for gst_*, paise otherwise
      thresholdPaise: z.number().int().nonnegative().nullable().optional(),
      effectiveFrom: z.string().regex(DATE_RE),
      effectiveTo: z.string().regex(DATE_RE).nullable().optional(),
    }).parse(req.body);

    if (body.effectiveTo && body.effectiveTo < body.effectiveFrom) {
      return res.status(400).json({ error: "Effective-to must be on or after effective-from" });
    }
    if ((body.chargeType === "gst_food" || body.chargeType === "gst_services") && body.value > 100) {
      return res.status(400).json({ error: "GST rate must be a percentage (0-100)" });
    }

    const result = await query(
      `insert into restaurant_charge_configs
         (restaurant_id, charge_type, value_numeric, threshold_paise, effective_from, effective_to, created_by)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning id, charge_type, value_numeric, threshold_paise, effective_from::text, effective_to::text, created_at`,
      [body.restaurantId, body.chargeType, body.value, body.thresholdPaise ?? null,
       body.effectiveFrom, body.effectiveTo ?? null, req.user!.id]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

adminRoutes.delete("/charges/:id", async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const result = await query("delete from restaurant_charge_configs where id = $1 returning id", [id]);
    if (!result.rows[0]) return res.status(404).json({ error: "Config not found" });
    res.json({ deleted: true });
  } catch (error) {
    next(error);
  }
});
