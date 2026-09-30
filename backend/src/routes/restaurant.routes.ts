import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import jwt from "jsonwebtoken";
import { requireAuth, requireRole, AuthUser } from "../auth";
import { config } from "../config";
import { query } from "../db";
import { emitOrderUpdate } from "../realtime";
import { searchDelhiNcrRestaurants } from "../services/google-places.service";
import { sendPushToUser } from "../services/push.service";
import { attachCustomization } from "../services/menu-customization.service";
import {
  getFinanceConfig, getPayoutCycles, getCycleOrders, getMonthlyInvoices,
  getMonthlyInvoice, renderInvoiceHtml, renderCycleCsv, weekStart, FinanceConfig,
} from "../services/restaurant-finance.service";
import { resolveCharges } from "../services/charge-config.service";
import { getRestaurantPayoutStatuses } from "../services/payout.service";
import { serviceAreaClause } from "../services/service-area";
import { createRefundForPaidOrder } from "../services/payment.service";

export const restaurantRoutes = Router();

function etaMinutes(distanceKm: number, activeOrders: number) {
  const prepMinutes = 18 + Math.min(activeOrders, 8) * 2;
  const travelMinutes = Math.ceil((distanceKm / 22) * 60);
  return Math.max(20, prepMinutes + travelMinutes);
}

const menuItemInput = z.object({
  name: z.string().min(2),
  description: z.string().optional(),
  pricePaise: z.number().int().positive(),
  photoUrl: z.string().url().optional(),
  isVeg: z.boolean().optional(),
  cuisineType: z.string().optional(),
  rating: z.number().min(0).max(5).optional(),
  googlePlaceId: z.string().optional(),
  isAvailable: z.boolean().default(true)
});

restaurantRoutes.get("/search", requireAuth, async (req, res, next) => {
  try {
    const filters = z.object({
      q: z.string().optional(),
      cuisine: z.string().optional(),
      diet: z.enum(["all", "veg", "non_veg"]).default("all"),
      minRating: z.coerce.number().min(0).max(5).optional(),
      maxPricePaise: z.coerce.number().int().positive().optional(),
      minPricePaise: z.coerce.number().int().nonnegative().optional(),
      dietary: z.string().optional(),   // jain | vegan | healthy | veg | non_veg (matches menu_items.dietary[])
      size: z.string().optional(),
      crust: z.string().optional(),
      style: z.string().optional(),
      toppings: z.string().optional(),  // csv -> overlap match against menu_items.toppings[]
      lat: z.coerce.number().optional(),
      lng: z.coerce.number().optional(),
      sort: z.enum(["rating_desc", "distance", "price_asc", "price_desc"]).default("distance")
    }).parse(req.query);
    const toppingsArr = filters.toppings
      ? filters.toppings.split(",").map(t => t.trim()).filter(Boolean)
      : null;

    const orderBy = {
      rating_desc: "coalesce(mi.rating, 0) desc, coalesce(r.cuisine_type, mi.cuisine_type, '') asc, mi.price_paise asc",
      distance: "distance_km asc nulls last, coalesce(mi.rating, 0) desc",
      price_asc: "mi.price_paise asc, coalesce(mi.rating, 0) desc",
      price_desc: "mi.price_paise desc, coalesce(mi.rating, 0) desc"
    }[filters.sort];

    const result = await query(
      `select mi.id as menu_item_id,
              mi.name as menu_item_name,
              mi.description,
              mi.price_paise,
              mi.photo_url,
              mi.is_veg,
              coalesce(mi.cuisine_type, r.cuisine_type) as cuisine_type,
              mi.rating,
              (select bool_and(coalesce(m2.is_veg, true))
                 from menu_items m2
                where m2.restaurant_id = r.id and m2.is_available = true) as is_pure_veg,
              r.id as restaurant_id,
              r.name as restaurant_name,
              r.address as restaurant_address,
              r.lat,
              r.lng,
              r.supports_delivery,
              r.supports_pickup,
              r.supports_dine_in,
              r.supports_quick_dine_in,
              case
                when $6::numeric is null or $7::numeric is null or r.lat is null or r.lng is null then null
                else (sqrt(power((r.lat - $6::numeric), 2) + power((r.lng - $7::numeric), 2)) * 111)
              end as distance_km
       from menu_items mi
       join restaurants r on r.id = mi.restaurant_id
       where mi.is_available = true
         and r.approval_status = 'approved'
         ${serviceAreaClause("r")}
         and ($1::text is null or mi.name ilike '%' || $1 || '%' or r.name ilike '%' || $1 || '%')
         and ($2::text is null or lower(coalesce(mi.cuisine_type, r.cuisine_type, '')) = lower($2))
         and ($3::text = 'all' or ($3::text = 'veg' and mi.is_veg is true) or ($3::text = 'non_veg' and mi.is_veg is false))
         and ($4::numeric is null or coalesce(mi.rating, 0) >= $4::numeric)
         and ($5::integer is null or mi.price_paise <= $5::integer)
         and ($8::integer is null or mi.price_paise >= $8::integer)
         and ($9::text is null or $9 = any(mi.dietary))
         and ($10::text is null or lower(mi.size_label) = lower($10))
         and ($11::text is null or lower(mi.crust) = lower($11))
         and ($12::text is null or lower(mi.style) = lower($12))
         and ($13::text[] is null or mi.toppings && $13::text[])
       order by ${orderBy}
       limit 100`,
      [
        filters.q || null,
        filters.cuisine || null,
        filters.diet,
        filters.minRating ?? null,
        filters.maxPricePaise ?? null,
        filters.lat ?? null,
        filters.lng ?? null,
        filters.minPricePaise ?? null,
        filters.dietary || null,
        filters.size || null,
        filters.crust || null,
        filters.style || null,
        toppingsArr
      ]
    );

    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.get("/trending", requireAuth, async (req, res, next) => {
  try {
    const filters = z.object({
      lat: z.coerce.number().optional(),
      lng: z.coerce.number().optional(),
      limit: z.coerce.number().int().min(1).max(50).default(30)
    }).parse(req.query);

    const result = await query(
      `with restaurant_stats as (
         select r.id,
                count(o.id) filter (where o.created_at >= now() - interval '7 days') as recent_orders,
                count(o.id) filter (where o.status = 'delivered' and o.created_at >= now() - interval '30 days') as delivered_orders,
                count(o.id) filter (where o.status in ('created', 'accepted', 'preparing', 'ready', 'picked_up', 'out_for_delivery')) as active_orders,
                avg(extract(epoch from (o.updated_at - o.created_at)) / 60)
                  filter (where o.status = 'delivered' and o.created_at >= now() - interval '30 days') as avg_delivery_minutes
         from restaurants r
         left join orders o on o.restaurant_id = r.id
         where r.approval_status = 'approved' and r.is_active = true
         ${serviceAreaClause("r")}
         group by r.id
       ),
       menu_stats as (
         select restaurant_id,
                avg(rating) as avg_menu_rating,
                min(price_paise) as starting_price_paise,
                max(photo_url) filter (where photo_url is not null) as photo_url
         from menu_items
         where is_available = true
         group by restaurant_id
       )
       select r.id,
              r.name,
              r.address,
              r.cuisine_type,
              r.lat,
              r.lng,
              r.supports_delivery,
              r.supports_pickup,
              r.supports_dine_in,
              r.supports_quick_dine_in,
              coalesce(rs.recent_orders, 0)::integer as recent_orders,
              coalesce(rs.delivered_orders, 0)::integer as delivered_orders,
              coalesce(rs.active_orders, 0)::integer as active_orders,
              round(coalesce(ms.avg_menu_rating, 0), 2) as rating,
              (select bool_and(coalesce(m2.is_veg, true))
                 from menu_items m2
                where m2.restaurant_id = r.id and m2.is_available = true) as is_pure_veg,
              ms.starting_price_paise,
              ms.photo_url,
              case
                when $1::numeric is null or $2::numeric is null or r.lat is null or r.lng is null then null
                else (sqrt(power((r.lat - $1::numeric), 2) + power((r.lng - $2::numeric), 2)) * 111)
              end as distance_km,
              round(
                (coalesce(rs.recent_orders, 0) * 2.2)
                + (coalesce(ms.avg_menu_rating, 0) * 8)
                + (coalesce(rs.delivered_orders, 0) * 0.35),
                2
              ) as trending_score,
              coalesce(round(rs.avg_delivery_minutes), 0)::integer as historical_eta_minutes
       from restaurants r
       join restaurant_stats rs on rs.id = r.id
       left join menu_stats ms on ms.restaurant_id = r.id
       where r.approval_status = 'approved'
       order by distance_km asc nulls last, trending_score desc, recent_orders desc, rating desc
       limit $3`,
      [filters.lat ?? null, filters.lng ?? null, filters.limit]
    );

    res.json(result.rows.map(row => ({
      ...row,
      predicted_eta_minutes: etaMinutes(Number(row.distance_km ?? 4), Number(row.active_orders ?? 0))
    })));
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.get("/:restaurantId/menu", requireAuth, async (req, res, next) => {
  try {
    const includeAll = req.query.all === "true" &&
      ["restaurant", "admin", "super_admin"].includes(req.user!.role);
    const result = await query(
      `SELECT mi.id,
              mi.id           AS menu_item_id,
              mi.name,
              mi.name         AS menu_item_name,
              mi.description,
              mi.price_paise,
              mi.photo_url,
              mi.is_veg,
              mi.cuisine_type,
              mi.rating,
              mi.is_available,
              mi.dietary,
              mi.size_label,
              mi.crust,
              mi.style,
              mi.toppings,
              mi.is_combo,
              mi.allergens,
              (SELECT coalesce(sum(oi.quantity), 0)
                 FROM order_items oi
                 JOIN orders o ON o.id = oi.order_id
                WHERE oi.menu_item_id = mi.id
                  AND o.status <> 'cancelled') AS order_count,
              r.id            AS restaurant_id,
              r.name          AS restaurant_name,
              r.address       AS restaurant_address,
              r.packaging_charge_paise,
              r.is_active     AS restaurant_is_active,
              r.contact_name  AS restaurant_legal_name,
              r.gst_number    AS restaurant_gst_number,
              r.fssai_license AS restaurant_fssai_license,
              r.created_at    AS restaurant_created_at,
              r.lat           AS restaurant_lat,
              r.lng           AS restaurant_lng,
              r.supports_delivery,
              r.supports_pickup,
              r.supports_dine_in,
              r.supports_quick_dine_in
       FROM   menu_items mi
       JOIN   restaurants r ON r.id = mi.restaurant_id
       WHERE  mi.restaurant_id = $1
         ${includeAll ? "" : "AND mi.is_available = true"}
       ORDER  BY mi.created_at ASC, mi.id ASC`,
      [req.params.restaurantId]
    );
    // Date-effective per-restaurant charges (admin Charges screen) ride on
    // every row so OG's checkout display matches server-side pricing exactly.
    const charges = await resolveCharges(String(req.params.restaurantId));
    const rows = (await attachCustomization(result.rows as Array<{ id: string }>)).map(r => ({
      ...r,
      packaging_charge_paise: charges.packagingPaise,
      effective_gst_food_percent: charges.gstFoodPercent,
      effective_gst_services_percent: charges.gstServicesPercent,
      effective_delivery_fee_paise: charges.deliveryFeePaise,
      effective_free_delivery_above_paise: charges.deliveryFreeAbovePaise,
      effective_platform_fee_paise: charges.platformFeePaise,
      effective_platform_min_paise: charges.platformMinPaise,
    }));
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

// ── Restaurant finance: weekly payouts + monthly tax invoices ────────────────
// Registered BEFORE the router-level guard because the report/invoice download
// endpoints are opened directly in a browser, which cannot set an Authorization
// header — they accept the JWT as a ?token= query param instead.

function financeAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.header("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7)
    : typeof req.query.token === "string" ? req.query.token : undefined;
  if (!token) return res.status(401).json({ error: "Missing token" });
  try {
    req.user = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] }) as AuthUser;
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
  if (!["restaurant", "admin", "super_admin"].includes(req.user.role)) {
    return res.status(403).json({ error: "Forbidden" });
  }
  return next();
}

/** Load finance config and enforce that the caller owns the restaurant (admins bypass). */
async function financeConfigFor(req: Request, res: Response): Promise<FinanceConfig | null> {
  const cfg = await getFinanceConfig(String(req.params.restaurantId));
  if (!cfg) {
    res.status(404).json({ error: "Restaurant not found" });
    return null;
  }
  const isAdmin = ["admin", "super_admin"].includes(req.user!.role);
  if (!isAdmin && cfg.owner_id !== req.user!.id) {
    res.status(403).json({ error: "Not your restaurant" });
    return null;
  }
  return cfg;
}

restaurantRoutes.get("/:restaurantId/finance/payouts", financeAuth, async (req, res, next) => {
  try {
    const cfg = await financeConfigFor(req, res);
    if (!cfg) return;
    const { currentCycle, pastCycles } = await getPayoutCycles(cfg);
    // Overlay REAL payout status/UTR (from restaurant_payouts) onto past cycles,
    // replacing the date-guessed "paid" with what actually moved. Cycles with no
    // payout row yet keep the computed status (a payout hasn't been run).
    const statuses = await getRestaurantPayoutStatuses(cfg.id);
    const pastWithStatus = pastCycles.map(c => {
      const real = statuses[c.cycleStart];
      if (!real) return c;
      return {
        ...c,
        status: real.status === "paid" ? "paid" : real.status === "failed" ? "processing" : real.status,
        payoutStatus: real.status,        // pending|processing|paid|failed (real)
        payoutRef: real.providerRef,      // UTR once paid
      };
    });
    res.json({
      commissionRate: Number(cfg.commission_rate),
      convenienceFeePaise: Number(cfg.convenience_fee_paise),
      currentCycle,
      pastCycles: pastWithStatus,
    });
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.get("/:restaurantId/finance/payouts/report", financeAuth, async (req, res, next) => {
  try {
    const cfg = await financeConfigFor(req, res);
    if (!cfg) return;
    const start = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(req.query.start);
    const cycleStart = weekStart(start);
    const { currentCycle, pastCycles } = await getPayoutCycles(cfg);
    const cycle = [currentCycle, ...pastCycles].find(c => c.cycleStart === cycleStart);
    if (!cycle) return res.status(404).json({ error: "No orders in this cycle" });
    const orders = await getCycleOrders(cfg, cycleStart);
    const csv = renderCycleCsv(cfg, cycle, orders);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="payout-report-${cycleStart}.csv"`);
    res.send(csv);
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.get("/:restaurantId/finance/invoices", financeAuth, async (req, res, next) => {
  try {
    const cfg = await financeConfigFor(req, res);
    if (!cfg) return;
    res.json({ invoices: await getMonthlyInvoices(cfg) });
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.get("/:restaurantId/finance/invoices/:period/download", financeAuth, async (req, res, next) => {
  try {
    const cfg = await financeConfigFor(req, res);
    if (!cfg) return;
    const period = z.string().regex(/^\d{4}-\d{2}$/).parse(req.params.period);
    const invoice = await getMonthlyInvoice(cfg, period);
    if (!invoice) return res.status(404).json({ error: "No invoice for this period" });
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(renderInvoiceHtml(cfg, invoice));
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.use(requireAuth, requireRole("restaurant", "admin", "super_admin"));

// ── Menu customization editor (variants, option groups, options, size prices) ──
// All gated to restaurant/admin by the guard above.

restaurantRoutes.post("/menu/:itemId/variants", async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(1),
      basePricePaise: z.number().int().nonnegative(),
      isDefault: z.boolean().default(false),
      isAvailable: z.boolean().default(true),
      sortOrder: z.number().int().default(0)
    }).parse(req.body);
    const r = await query(
      `insert into menu_item_variants (menu_item_id, name, base_price_paise, is_default, is_available, sort_order)
       values ($1,$2,$3,$4,$5,$6) returning *`,
      [req.params.itemId, body.name, body.basePricePaise, body.isDefault, body.isAvailable, body.sortOrder]
    );
    res.status(201).json(r.rows[0]);
  } catch (error) { next(error); }
});

restaurantRoutes.delete("/menu/variants/:variantId", async (req, res, next) => {
  try {
    await query("delete from menu_item_variants where id = $1", [req.params.variantId]);
    res.json({ ok: true });
  } catch (error) { next(error); }
});

restaurantRoutes.post("/menu/:itemId/option-groups", async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(1),
      minSelect: z.number().int().nonnegative().default(0),
      maxSelect: z.number().int().positive().default(1),
      isRequired: z.boolean().default(false),
      sortOrder: z.number().int().default(0)
    }).parse(req.body);
    if (body.minSelect > body.maxSelect) {
      return res.status(400).json({ error: "minSelect cannot exceed maxSelect" });
    }
    const r = await query(
      `insert into menu_item_option_groups (menu_item_id, name, min_select, max_select, is_required, sort_order)
       values ($1,$2,$3,$4,$5,$6) returning *`,
      [req.params.itemId, body.name, body.minSelect, body.maxSelect, body.isRequired, body.sortOrder]
    );
    res.status(201).json(r.rows[0]);
  } catch (error) { next(error); }
});

restaurantRoutes.delete("/menu/option-groups/:groupId", async (req, res, next) => {
  try {
    await query("delete from menu_item_option_groups where id = $1", [req.params.groupId]);
    res.json({ ok: true });
  } catch (error) { next(error); }
});

restaurantRoutes.post("/menu/option-groups/:groupId/options", async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(1),
      priceDeltaPaise: z.number().int().default(0),
      isVeg: z.boolean().nullable().default(null),
      isDefault: z.boolean().default(false),
      isMostOrdered: z.boolean().default(false),
      photoUrl: z.string().url().nullable().default(null),
      isAvailable: z.boolean().default(true),
      maxQty: z.number().int().positive().default(1),
      sortOrder: z.number().int().default(0)
    }).parse(req.body);
    const r = await query(
      `insert into menu_item_options
         (group_id, name, price_delta_paise, is_veg, is_default, is_most_ordered, photo_url, is_available, max_qty, sort_order)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,
      [req.params.groupId, body.name, body.priceDeltaPaise, body.isVeg, body.isDefault, body.isMostOrdered, body.photoUrl, body.isAvailable, body.maxQty, body.sortOrder]
    );
    res.status(201).json(r.rows[0]);
  } catch (error) { next(error); }
});

restaurantRoutes.delete("/menu/options/:optionId", async (req, res, next) => {
  try {
    await query("delete from menu_item_options where id = $1", [req.params.optionId]);
    res.json({ ok: true });
  } catch (error) { next(error); }
});

// Set the size-dependent price matrix for one option (replaces existing rows).
restaurantRoutes.put("/menu/options/:optionId/prices", async (req, res, next) => {
  try {
    const body = z.object({
      prices: z.array(z.object({
        variantId: z.string().uuid(),
        priceDeltaPaise: z.number().int()
      })).max(36)
    }).parse(req.body);
    await query("delete from menu_item_option_prices where option_id = $1", [req.params.optionId]);
    for (const p of body.prices) {
      await query(
        `insert into menu_item_option_prices (option_id, variant_id, price_delta_paise)
         values ($1,$2,$3)
         on conflict (option_id, variant_id) do update set price_delta_paise = excluded.price_delta_paise`,
        [req.params.optionId, p.variantId, p.priceDeltaPaise]
      );
    }
    res.json({ ok: true, count: body.prices.length });
  } catch (error) { next(error); }
});

restaurantRoutes.post("/", async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(2),
      address: z.string().min(5),
      contactName: z.string().optional(),
      contactPhone: z.string().optional(),
      cuisineType: z.string().optional(),
      fssaiLicense: z.string().optional(),
      gstNumber: z.string().optional(),
      bankAccountLast4: z.string().optional(),
      lat: z.number().optional(),
      lng: z.number().optional()
    }).parse(req.body);

    const result = await query(
      `insert into restaurants (
         owner_id, name, address, contact_name, contact_phone, cuisine_type,
         fssai_license, gst_number, bank_account_last4, onboarding_status,
         approval_status, lat, lng
       )
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'submitted', 'pending', $10, $11)
       returning *`,
      [
        req.user!.id,
        body.name,
        body.address,
        body.contactName ?? null,
        body.contactPhone ?? null,
        body.cuisineType ?? null,
        body.fssaiLicense ?? null,
        body.gstNumber ?? null,
        body.bankAccountLast4 ?? null,
        body.lat ?? null,
        body.lng ?? null
      ]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

const IFSC = z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "Invalid IFSC code");
const ACCOUNT_NO = z.string().regex(/^\d{9,18}$/, "Account number must be 9-18 digits");

restaurantRoutes.post("/onboarding", async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(2),
      address: z.string().min(5),
      contactName: z.string().min(2),
      contactPhone: z.string().min(8),
      cuisineType: z.string().min(2),
      fssaiLicense: z.string().optional(),
      gstNumber: z.string().optional(),
      bankAccountLast4: z.string().length(4).optional(),
      bankName: z.string().max(80).optional(),
      ifscCode: IFSC.optional(),
      bankAccountNumber: ACCOUNT_NO.optional(),
      lat: z.number().optional(),
      lng: z.number().optional()
    }).parse(req.body);

    // Full account number wins; last4 is always derived from it when present.
    const last4 = body.bankAccountNumber ? body.bankAccountNumber.slice(-4) : body.bankAccountLast4 ?? null;

    const result = await query(
      `insert into restaurants (
         owner_id, name, address, contact_name, contact_phone, cuisine_type,
         fssai_license, gst_number, bank_account_last4, bank_name, ifsc_code,
         bank_account_number, onboarding_status, approval_status, lat, lng
       )
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'submitted', 'pending', $13, $14)
       returning *`,
      [
        req.user!.id,
        body.name,
        body.address,
        body.contactName,
        body.contactPhone,
        body.cuisineType,
        body.fssaiLicense ?? null,
        body.gstNumber ?? null,
        last4,
        body.bankName ?? null,
        body.ifscCode ?? null,
        body.bankAccountNumber ?? null,
        body.lat ?? null,
        body.lng ?? null
      ]
    );

    res.status(201).json({
      ...result.rows[0],
      nextStep: "Restaurant submitted for Super Admin approval"
    });
  } catch (error) {
    next(error);
  }
});

// Update the owner's restaurant profile. This was entirely missing — the apps
// could only INSERT via onboarding, so "edited" profiles never persisted or
// displayed. Only provided fields change; last4 stays in sync with the account
// number.
restaurantRoutes.patch("/mine/profile", requireAuth, requireRole("restaurant"), async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(2).optional(),
      address: z.string().min(5).optional(),
      contactName: z.string().min(2).optional(),
      contactPhone: z.string().min(8).optional(),
      cuisineType: z.string().min(2).optional(),
      fssaiLicense: z.string().max(20).nullable().optional(),
      gstNumber: z.string().max(20).nullable().optional(),
      bankName: z.string().max(80).nullable().optional(),
      ifscCode: IFSC.nullable().optional(),
      bankAccountNumber: ACCOUNT_NO.nullable().optional(),
    }).parse(req.body);

    const sets: string[] = [];
    const params: unknown[] = [];
    const add = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };

    if (body.name !== undefined) add("name", body.name);
    if (body.address !== undefined) add("address", body.address);
    if (body.contactName !== undefined) add("contact_name", body.contactName);
    if (body.contactPhone !== undefined) add("contact_phone", body.contactPhone);
    if (body.cuisineType !== undefined) add("cuisine_type", body.cuisineType);
    if (body.fssaiLicense !== undefined) add("fssai_license", body.fssaiLicense);
    if (body.gstNumber !== undefined) add("gst_number", body.gstNumber);
    if (body.bankName !== undefined) add("bank_name", body.bankName);
    if (body.ifscCode !== undefined) add("ifsc_code", body.ifscCode);
    if (body.bankAccountNumber !== undefined) {
      add("bank_account_number", body.bankAccountNumber);
      add("bank_account_last4", body.bankAccountNumber ? body.bankAccountNumber.slice(-4) : null);
    }
    if (sets.length === 0) return res.status(400).json({ error: "No fields to update" });

    params.push(req.user!.id);
    // Target the same row the apps display (myRestaurants[0]) — an owner can
    // have multiple restaurants and a bare owner_id match would update all.
    const result = await query(
      `update restaurants set ${sets.join(", ")}, updated_at = now()
       where id = (
         select id from restaurants where owner_id = $${params.length}
         order by is_active desc, updated_at desc limit 1
       )
       returning *`,
      params
    );
    if (!result.rows[0]) return res.status(404).json({ error: "No restaurant found for this account" });
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.get("/google-places/delhi-ncr", requireRole("admin", "super_admin", "restaurant"), async (req, res, next) => {
  try {
    const query = z.object({
      lat: z.coerce.number().optional(),
      lng: z.coerce.number().optional(),
      radiusMeters: z.coerce.number().optional(),
      minRating: z.coerce.number().default(3),
      limit: z.coerce.number().int().default(20)
    }).parse(req.query);

    res.json({
      source: "google-places",
      region: config.serviceRegionName,
      minRating: query.minRating,
      restaurants: await searchDelhiNcrRestaurants(query)
    });
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.get("/google-places/region", requireRole("admin", "super_admin", "restaurant"), async (req, res, next) => {
  try {
    const query = z.object({
      lat: z.coerce.number().optional(),
      lng: z.coerce.number().optional(),
      radiusMeters: z.coerce.number().optional(),
      minRating: z.coerce.number().default(3),
      limit: z.coerce.number().int().default(20)
    }).parse(req.query);

    res.json({
      source: "google-places",
      region: config.serviceRegionName,
      minRating: query.minRating,
      restaurants: await searchDelhiNcrRestaurants(query)
    });
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.get("/mine", async (req, res, next) => {
  try {
    const result = await query("select * from restaurants where owner_id = $1 order by is_active desc, updated_at desc", [req.user!.id]);
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

// ── Restaurant-owned drivers (Model 1) ──────────────────────────────────────
// A driver becomes active only when BOTH gates pass: the owner vouches
// (owner_approved) AND the platform verifies Aadhaar KYC (approval_status).
/**
 * Enforce that the caller owns the restaurant named in :restaurantId (admins
 * bypass). Returns false and sends the response when it does not hold.
 *
 * The role guard on this router only proves the caller is *a* restaurant — not
 * that it is *this* restaurant. Routes that read another tenant's data must
 * call this, or the path param alone decides what you can see: a restaurant
 * token could read any restaurant's orders, including customer names, phone
 * numbers and delivery addresses. Mirrors financeConfigFor()'s check, which
 * already gates the /finance routes correctly.
 */
async function assertOwnsRestaurant(req: Request, res: Response, restaurantId: string): Promise<boolean> {
  if (["admin", "super_admin"].includes(req.user!.role)) return true;
  const owned = await query<{ id: string }>(
    "select id from restaurants where id = $1 and owner_id = $2",
    [restaurantId, req.user!.id]
  );
  if (!owned.rows[0]) {
    res.status(403).json({ error: "Not your restaurant" });
    return false;
  }
  return true;
}

async function ownerRestaurantId(userId: string): Promise<string | null> {
  const r = await query<{ id: string }>(
    "select id from restaurants where owner_id = $1 order by is_active desc, updated_at desc limit 1",
    [userId]
  );
  return r.rows[0]?.id ?? null;
}

restaurantRoutes.get("/mine/drivers", async (req, res, next) => {
  try {
    const restId = await ownerRestaurantId(req.user!.id);
    if (!restId) return res.json([]);
    const result = await query(
      `select u.id, u.name, u.phone,
              coalesce(d.approval_status, 'not_started') as kyc_status,
              coalesce(d.owner_approved, false)          as owner_approved,
              (coalesce(d.owner_approved, false) and d.approval_status = 'approved') as active
         from users u
         left join driver_onboarding d on d.user_id = u.id
        where u.owner_restaurant_id = $1 and u.role = 'driver'
        order by u.created_at desc`,
      [restId]
    );
    res.json(result.rows);
  } catch (error) { next(error); }
});

restaurantRoutes.post("/mine/drivers", async (req, res, next) => {
  try {
    const body = z.object({
      phone: z.string().trim().min(8).max(15),
      name: z.string().trim().min(1).max(80),
    }).parse(req.body);
    const restId = await ownerRestaurantId(req.user!.id);
    if (!restId) return res.status(404).json({ error: "No restaurant found for this owner" });

    const existing = await query<{ id: string; role: string; owner_restaurant_id: string | null }>(
      "select id, role, owner_restaurant_id from users where phone = $1 order by created_at desc limit 1",
      [body.phone]
    );
    const u = existing.rows[0];
    if (u) {
      if (u.owner_restaurant_id === restId) return res.status(200).json({ id: u.id, alreadyAdded: true });
      if (u.owner_restaurant_id) return res.status(409).json({ error: "This number is already a driver for another restaurant" });
      if (u.role !== "driver") return res.status(409).json({ error: "This number is already registered to a non-driver account" });
      await query("update users set owner_restaurant_id = $1, name = coalesce(name, $2) where id = $3", [restId, body.name, u.id]);
      return res.status(200).json({ id: u.id });
    }
    const ins = await query<{ id: string }>(
      "insert into users (phone, name, role, owner_restaurant_id) values ($1, $2, 'driver', $3) returning id",
      [body.phone, body.name, restId]
    );
    res.status(201).json({ id: ins.rows[0].id });
  } catch (error) { next(error); }
});

// Owner's half of the dual gate — vouch for (or revoke) their rider.
restaurantRoutes.patch("/mine/drivers/:driverId/approve", async (req, res, next) => {
  try {
    const { approved } = z.object({ approved: z.boolean() }).parse(req.body);
    const restId = await ownerRestaurantId(req.user!.id);
    if (!restId) return res.status(404).json({ error: "No restaurant found" });
    const own = await query("select id from users where id = $1 and owner_restaurant_id = $2 and role = 'driver'", [req.params.driverId, restId]);
    if (!own.rows[0]) return res.status(404).json({ error: "Driver not found in your fleet" });
    await query(
      `insert into driver_onboarding (user_id, full_name, owner_approved, owner_approved_at)
       values ($1, coalesce((select name from users where id = $1), 'Driver'), $2, case when $2 then now() else null end)
       on conflict (user_id) do update
         set owner_approved = $2, owner_approved_at = case when $2 then now() else null end, updated_at = now()`,
      [req.params.driverId, approved]
    );
    res.json({ ownerApproved: approved });
  } catch (error) { next(error); }
});

restaurantRoutes.delete("/mine/drivers/:driverId", async (req, res, next) => {
  try {
    const restId = await ownerRestaurantId(req.user!.id);
    if (!restId) return res.status(404).json({ error: "No restaurant found" });
    const result = await query(
      "update users set owner_restaurant_id = null where id = $1 and owner_restaurant_id = $2 and role = 'driver' returning id",
      [req.params.driverId, restId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Driver not found in your fleet" });
    res.json({ removed: true });
  } catch (error) { next(error); }
});

restaurantRoutes.patch("/mine/active", async (req, res, next) => {
  try {
    const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body);
    const result = await query(
      `update restaurants set is_active = $1, updated_at = now()
       where owner_id = $2 returning id, name, is_active`,
      [isActive, req.user!.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Restaurant not found" });
    res.json({ isActive: result.rows[0].is_active });
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.patch("/mine/order-types", async (req, res, next) => {
  try {
    const body = z.object({
      supportsDelivery: z.boolean().optional(),
      supportsPickup: z.boolean().optional(),
      supportsDineIn: z.boolean().optional(),
      supportsQuickDineIn: z.boolean().optional()
    }).parse(req.body);

    const current = await query<{
      id: string;
      supports_delivery: boolean;
      supports_pickup: boolean;
      supports_dine_in: boolean;
      supports_quick_dine_in: boolean;
    }>(
      `select id, supports_delivery, supports_pickup, supports_dine_in, supports_quick_dine_in
       from restaurants where owner_id = $1 order by is_active desc, updated_at desc limit 1`,
      [req.user!.id]
    );
    if (!current.rows[0]) return res.status(404).json({ error: "Restaurant not found" });

    const next_ = {
      supports_delivery: body.supportsDelivery ?? current.rows[0].supports_delivery,
      supports_pickup: body.supportsPickup ?? current.rows[0].supports_pickup,
      supports_dine_in: body.supportsDineIn ?? current.rows[0].supports_dine_in,
      supports_quick_dine_in: body.supportsQuickDineIn ?? current.rows[0].supports_quick_dine_in
    };

    // A restaurant must offer at least one order type to remain orderable.
    if (!next_.supports_delivery && !next_.supports_pickup && !next_.supports_dine_in && !next_.supports_quick_dine_in) {
      return res.status(400).json({ error: "At least one order type must remain enabled" });
    }

    const result = await query(
      `update restaurants set
         supports_delivery = $1,
         supports_pickup = $2,
         supports_dine_in = $3,
         supports_quick_dine_in = $4,
         updated_at = now()
       where id = $5
       returning id, supports_delivery, supports_pickup, supports_dine_in, supports_quick_dine_in`,
      [next_.supports_delivery, next_.supports_pickup, next_.supports_dine_in, next_.supports_quick_dine_in, current.rows[0].id]
    );
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

// Set filter attributes on an item (dietary/size/crust/style/toppings). Coalesce —
// only provided fields change. Restaurant/admin gated by the guard above.
restaurantRoutes.patch("/menu/:itemId/attributes", async (req, res, next) => {
  try {
    const body = z.object({
      dietary: z.array(z.string()).optional(),
      sizeLabel: z.string().nullable().optional(),
      crust: z.string().nullable().optional(),
      style: z.string().nullable().optional(),
      toppings: z.array(z.string()).optional()
    }).parse(req.body);
    const result = await query(
      `update menu_items
       set dietary    = coalesce($1, dietary),
           size_label = coalesce($2, size_label),
           crust      = coalesce($3, crust),
           style      = coalesce($4, style),
           toppings   = coalesce($5, toppings),
           updated_at = now()
       where id = $6
         and (restaurant_id in (select id from restaurants where owner_id = $7)
              or $8 in ('admin', 'super_admin'))
       returning id, dietary, size_label, crust, style, toppings`,
      [
        body.dietary ?? null,
        body.sizeLabel ?? null,
        body.crust ?? null,
        body.style ?? null,
        body.toppings ?? null,
        req.params.itemId,
        req.user!.id,
        req.user!.role
      ]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Item not found" });
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.post("/:restaurantId/menu", async (req, res, next) => {
  try {
    const body = menuItemInput.parse(req.body);

    if (!["admin", "super_admin"].includes(req.user!.role)) {
      const own = await query("select id from restaurants where id = $1 and owner_id = $2", [req.params.restaurantId, req.user!.id]);
      if (!own.rows[0]) return res.status(403).json({ error: "Forbidden" });
    }

    const result = await query(
      `insert into menu_items (
         restaurant_id, name, description, price_paise, photo_url, is_veg,
         cuisine_type, rating, google_place_id, is_available
       )
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       returning *`,
      [
        req.params.restaurantId,
        body.name,
        body.description ?? null,
        body.pricePaise,
        body.photoUrl ?? null,
        body.isVeg ?? null,
        body.cuisineType ?? null,
        body.rating ?? null,
        body.googlePlaceId ?? null,
        body.isAvailable
      ]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});


restaurantRoutes.post("/:restaurantId/menu/import", async (req, res, next) => {
  try {
    const body = z.object({
      items: z.array(menuItemInput).min(1).max(100)
    }).parse(req.body);

    if (!["admin", "super_admin"].includes(req.user!.role)) {
      const own = await query("select id from restaurants where id = $1 and owner_id = $2", [req.params.restaurantId, req.user!.id]);
      if (!own.rows[0]) return res.status(403).json({ error: "Forbidden" });
    }

    const values: unknown[] = [];
    const placeholders = body.items.map((item, index) => {
      const offset = index * 10;
      values.push(
        req.params.restaurantId,
        item.name,
        item.description ?? null,
        item.pricePaise,
        item.photoUrl ?? null,
        item.isVeg ?? null,
        item.cuisineType ?? null,
        item.rating ?? null,
        item.googlePlaceId ?? null,
        item.isAvailable
      );
      return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 8}, $${offset + 9}, $${offset + 10})`;
    });

    const result = await query(
      `insert into menu_items (
         restaurant_id, name, description, price_paise, photo_url, is_veg,
         cuisine_type, rating, google_place_id, is_available
       )
       values ${placeholders.join(", ")}
       returning *`,
      values
    );

    res.status(201).json({ imported: result.rowCount, items: result.rows });
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.patch("/menu/:itemId", async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(2).optional(),
      description: z.string().optional(),
      pricePaise: z.number().int().positive().optional(),
      photoUrl: z.string().url().optional(),
      isVeg: z.boolean().optional(),
      cuisineType: z.string().optional(),
      rating: z.number().min(0).max(5).optional(),
      googlePlaceId: z.string().optional(),
      isAvailable: z.boolean().optional()
    }).parse(req.body);

    const result = await query(
      `update menu_items
       set name = coalesce($1, name),
           description = coalesce($2, description),
           price_paise = coalesce($3, price_paise),
           photo_url = coalesce($4, photo_url),
           is_veg = coalesce($5, is_veg),
           cuisine_type = coalesce($6, cuisine_type),
           rating = coalesce($7, rating),
           google_place_id = coalesce($8, google_place_id),
           is_available = coalesce($9, is_available),
           updated_at = now()
       where id = $10
         and (restaurant_id in (select id from restaurants where owner_id = $11)
              or $12 in ('admin', 'super_admin'))
       returning *`,
      [
        body.name ?? null,
        body.description ?? null,
        body.pricePaise ?? null,
        body.photoUrl ?? null,
        body.isVeg ?? null,
        body.cuisineType ?? null,
        body.rating ?? null,
        body.googlePlaceId ?? null,
        body.isAvailable ?? null,
        req.params.itemId,
        req.user!.id,
        req.user!.role
      ]
    );
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.delete("/menu/:itemId", async (req, res, next) => {
  try {
    await query(
      `delete from menu_items where id = $1
         and (restaurant_id in (select id from restaurants where owner_id = $2)
              or $3 in ('admin', 'super_admin'))`,
      [req.params.itemId, req.user!.id, req.user!.role]
    );
    res.json({ deleted: true });
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.get("/:restaurantId/orders", async (req, res, next) => {
  try {
    if (!(await assertOwnsRestaurant(req, res, String(req.params.restaurantId)))) return;
    const isHistory = req.query.history === "true";
    const page  = Math.max(1, Number(req.query.page) || 1);
    const limit = isHistory ? Math.min(100, Math.max(1, Number(req.query.limit) || 50)) : 100;
    const offset = (page - 1) * limit;

    const terminalStatuses = ["picked_up", "delivered", "completed", "cancelled"];
    const activeStatuses   = ["created", "accepted", "preparing", "ready", "out_for_delivery",
                              "on_the_way", "table_requested", "table_confirmed", "deposit_paid",
                              "dine_in_arrived", "bill_sent", "pending"];

    const whereStatuses = isHistory ? terminalStatuses : activeStatuses;
    const placeholders  = whereStatuses.map((_, i) => `$${i + 2}`).join(", ");

    const baseSelect = `select o.*,
              coalesce(c.name, nullif(trim(coalesce(c.first_name,'') || ' ' || coalesce(c.last_name,'')), '')) as customer_name,
              c.phone as customer_phone,
              d.name  as driver_name,    d.phone as driver_phone
       from orders o
       left join users c on c.id = o.customer_id
       left join users d on d.id = o.driver_id
       where o.restaurant_id = $1 and o.status::text = any(array[${placeholders}])
       order by o.created_at desc`;

    const params: unknown[] = [req.params.restaurantId, ...whereStatuses];

    if (isHistory) {
      const [countResult, dataResult] = await Promise.all([
        query(`select count(*) from orders where restaurant_id = $1 and status::text = any(array[${placeholders}])`, params),
        query(`${baseSelect} limit $${params.length + 1} offset $${params.length + 2}`, [...params, limit, offset]),
      ]);
      const total = Number(countResult.rows[0]?.count ?? 0);
      res.json({ items: dataResult.rows, total, page, limit, totalPages: Math.ceil(total / limit) });
    } else {
      const result = await query(`${baseSelect} limit ${limit}`, params);
      res.json(result.rows);
    }
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.patch("/orders/:orderId/decision", async (req, res, next) => {
  try {
    const body = z.object({
      decision: z.enum(["accepted", "cancelled"]),
      reason: z.string().min(3).max(300).optional()
    }).parse(req.body);

    // Load the order under the same ownership predicate the update uses, so we
    // can (a) 404 instead of silently no-op'ing, and (b) refuse decisions that
    // do not make sense for the order's current state. Previously this endpoint
    // accepted any decision from any state — it would "cancel" an order that
    // was already delivered — and when the ownership predicate matched nothing
    // it still wrote a status-history row and returned 200 with an empty body.
    const existing = await query<{ id: string; status: string; customer_id: string | null }>(
      `select o.id, o.status::text as status, o.customer_id
         from orders o
        where o.id = $1
          and (o.restaurant_id in (select id from restaurants where owner_id = $2)
               or $3 in ('admin', 'super_admin'))`,
      [req.params.orderId, req.user!.id, req.user!.role]
    );
    const order = existing.rows[0];
    if (!order) return res.status(404).json({ error: "Order not found, or not your restaurant" });

    // Idempotent retry (the apps send an idempotency key and may re-send).
    if (order.status === body.decision) return res.json(order);

    if (body.decision === "accepted" && order.status !== "created") {
      return res.status(409).json({ error: `Only a new order can be accepted (order is ${order.status})` });
    }
    // Mirrors canCancelOrder()'s policy on the /orders/:id/cancel path: no
    // cancellation once the food is with a driver or the order is finished.
    const CANCELLABLE = ["created", "accepted", "preparing", "ready", "on_the_way"];
    if (body.decision === "cancelled" && !CANCELLABLE.includes(order.status)) {
      return res.status(409).json({ error: `Order cannot be cancelled once it is ${order.status}` });
    }

    const cancelReason = body.reason ?? "Restaurant declined the order";
    const result = await query(
      `update orders
       set status = $1::order_status,
           estimated_delivery_at = case
             when $1::text = 'accepted' then coalesce(estimated_delivery_at, now() + interval '45 minutes')
             else estimated_delivery_at
           end,
           cancellation_reason = case when $1::text = 'cancelled' then $5::text else cancellation_reason end,
           cancelled_by         = case when $1::text = 'cancelled' then $3::uuid else cancelled_by end,
           cancelled_at         = case when $1::text = 'cancelled' then now() else cancelled_at end,
           updated_at = now()
       where id = $2
         and (restaurant_id in (select id from restaurants where owner_id = $3)
              or $4 in ('admin', 'super_admin'))
       returning *`,
      [body.decision, req.params.orderId, req.user!.id, req.user!.role, cancelReason]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Order not found, or not your restaurant" });

    await query(
      `insert into order_status_history (order_id, status, changed_by, note)
       values ($1, $2::order_status, $3, $4)`,
      [req.params.orderId, body.decision, req.user!.id,
       body.decision === "cancelled" ? `Restaurant cancelled order: ${cancelReason}` : `Restaurant ${body.decision} order`]
    );

    // Refund a prepaid order the restaurant just rejected. This endpoint is what
    // KREW's Reject button calls, and it never refunded — a customer who paid
    // online simply lost the money. Called after the update commits, for the
    // same deadlock reason documented on the /orders/:id/cancel path.
    if (body.decision === "cancelled") {
      await createRefundForPaidOrder(String(req.params.orderId), cancelReason);
    }

    emitOrderUpdate(req.params.orderId, result.rows[0]);

    if (result.rows[0]?.customer_id) {
      if (body.decision === "accepted") {
        sendPushToUser(
          result.rows[0].customer_id,
          "Order Accepted! 🎉",
          "Your order has been accepted. Sit back while the restaurant prepares your food.",
          { orderId: req.params.orderId, type: "order_accepted" }
        ).catch(() => {});
      } else {
        sendPushToUser(
          result.rows[0].customer_id,
          "Order Cancelled",
          "Unfortunately the restaurant had to cancel your order.",
          { orderId: req.params.orderId, type: "order_cancelled" }
        ).catch(() => {});
      }
    }

    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.patch("/orders/:orderId/update-prep", async (req, res, next) => {
  try {
    const { prepMinutes } = z.object({ prepMinutes: z.number().int().min(1).max(120) }).parse(req.body);
    const result = await query(
      `update orders set estimated_delivery_at = now() + ($1 * interval '1 minute'), updated_at = now()
       where id = $2 and restaurant_id in (select id from restaurants where owner_id = $3)
         and status in ('accepted', 'preparing')
       returning id, estimated_delivery_at`,
      [prepMinutes, req.params.orderId, req.user!.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Order not found or cannot update ETA" });
    emitOrderUpdate(req.params.orderId, { id: req.params.orderId, estimated_delivery_at: result.rows[0].estimated_delivery_at });
    res.json({ estimatedDeliveryAt: result.rows[0].estimated_delivery_at });
  } catch (error) { next(error); }
});

restaurantRoutes.post("/orders/:orderId/serve", async (req, res, next) => {
  try {
    const result = await query(
      `update orders
       set status = 'completed', updated_at = now()
       where id = $1
         and order_type = 'quick_dine_in'
         and status in ('preparing', 'ready', 'accepted')
         and restaurant_id in (select id from restaurants where owner_id = $2)
       returning id, status, customer_id, total_paise`,
      [req.params.orderId, req.user!.id]
    );

    if (!result.rows[0]) {
      return res.status(404).json({ error: "Quick dine-in order not found or already completed" });
    }

    await query(
      `insert into order_status_history (order_id, status, changed_by, note)
       values ($1, 'completed', $2, 'Restaurant marked order served')`,
      [req.params.orderId, req.user!.id]
    );

    emitOrderUpdate(req.params.orderId, { id: req.params.orderId, status: "completed" });

    const { customer_id, total_paise } = result.rows[0];
    sendPushToUser(
      customer_id,
      "Your food is being served! 🍽️",
      `Enjoy your meal — whenever you're ready, please settle ₹${Math.round(Number(total_paise) / 100)} at the counter. Thank you!`,
      { orderId: req.params.orderId, type: "quick_dine_in_served" }
    ).catch(() => {});

    res.json({ status: "completed", orderId: req.params.orderId });
  } catch (error) {
    next(error);
  }
});

restaurantRoutes.get("/:restaurantId/earnings", async (req, res, next) => {
  try {
    if (!(await assertOwnsRestaurant(req, res, String(req.params.restaurantId)))) return;
    const result = await query(
      `select count(*) as orders,
              coalesce(sum(total_paise), 0) as gross_paise,
              coalesce(sum(total_paise) * 0.82, 0)::integer as estimated_payout_paise
       from orders
       where restaurant_id = $1
         and status = 'delivered'`,
      [req.params.restaurantId]
    );
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});
