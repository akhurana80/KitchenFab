import { Router } from "express";
import { createHash } from "crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { requireAuth, requireRole } from "../auth";
import { awardLoyaltyPoints } from "../services/loyalty.service";
import { query, transaction } from "../db";
import { emitOrderUpdate } from "../realtime";
import { sendPushToUser } from "../services/push.service";
import { sendInvoiceEmail } from "../services/invoice.service";
import { resolveCharges, DEFAULT_CHARGES, ResolvedCharges } from "../services/charge-config.service";
import { createRefundForPaidOrder } from "../services/payment.service";

export const orderRoutes = Router();

function routeParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value ?? "";
}

function hashRequestBody(body: unknown) {
  return createHash("sha256").update(JSON.stringify(body)).digest("hex");
}

const cartModifierInput = z.object({
  name: z.string().min(1).max(120),
  pricePaise: z.number().int().nonnegative().default(0)
});

const orderItemInput = z.object({
  name: z.string().min(1),
  quantity: z.number().int().positive(),
  pricePaise: z.number().int().positive(),
  modifiers: z.array(cartModifierInput).max(40).default([]),
  // When present, the server recomputes price authoritatively from the DB and
  // validates the selection. Absent → legacy client-priced path (unchanged).
  menuItemId: z.string().uuid().optional(),
  variantId: z.string().uuid().optional(),
  optionIds: z.array(z.string().uuid()).max(40).optional()
});

type OrderItemInput = z.infer<typeof orderItemInput>;

type PricingBreakdown = {
  subtotalPaise: number;
  taxPaise: number;
  /** 5% GST on items + packaging (restaurant supply, remitted by platform under 9(5)). */
  gstFoodPaise: number;
  /** 18% GST on platform + delivery fees (the platform's own services). */
  gstServicesPaise: number;
  platformFeePaise: number;
  deliveryFeePaise: number;
  packagingPaise: number;
  tipPaise: number;
  discountPaise: number;
  totalPaise: number;
  couponCode: string | null;
};

type OfferRow = {
  code: string;
  discount_type: "flat" | "percent";
  discount_value: number;
  min_order_paise: number;
};

function itemUnitPricePaise(item: OrderItemInput) {
  return item.pricePaise + item.modifiers.reduce((sum, modifier) => sum + modifier.pricePaise, 0);
}

// Pickup: 25% deposit is taken at order placement; the remaining 75% is paid at
// the counter on arrival. (Dine-in still uses a separate 50/50 split.)
const PICKUP_DEPOSIT_RATE = 0.25;
const pickupDeposit = (totalPaise: number) => Math.round(totalPaise * PICKUP_DEPOSIT_RATE);

async function priceOrder(client: PoolClient, items: OrderItemInput[], couponCode?: string, orderType: "delivery" | "pickup" | "dine_in" | "quick_dine_in" = "delivery", extras: { packagingPaise?: number; tipPaise?: number; charges?: ResolvedCharges } = {}): Promise<PricingBreakdown | { error: string }> {
  // Per-restaurant, date-effective charges (admin Charges screen). DEFAULT_CHARGES
  // mirrors the historical hardcoded pricing for callers that don't resolve.
  const charges = extras.charges ?? DEFAULT_CHARGES;
  const packagingPaise = Math.max(0, extras.packagingPaise ?? 0);
  const tipPaise = Math.max(0, extras.tipPaise ?? 0);
  const subtotalPaise = items.reduce((sum, item) => sum + item.quantity * itemUnitPricePaise(item), 0);
  const platformFeePaise = (charges.platformMinPaise == null || subtotalPaise >= charges.platformMinPaise) ? charges.platformFeePaise : 0;
  const deliveryFeePaise = (orderType === "pickup" || orderType === "dine_in" || orderType === "quick_dine_in")
    ? 0
    : (charges.deliveryFreeAbovePaise != null && subtotalPaise >= charges.deliveryFreeAbovePaise ? 0 : charges.deliveryFeePaise);
  // GST bifurcation (verified against Zomato bills): gst_food % on the
  // restaurant's supply (items + packaging — composite supply, remitted by the
  // platform under Section 9(5)); gst_services % on the platform's own services
  // (platform fee + delivery fee). Tips are a pass-through to the rider — no GST.
  const gstFoodPaise = Math.round((subtotalPaise + packagingPaise) * charges.gstFoodPercent / 100);
  const gstServicesPaise = Math.round((platformFeePaise + deliveryFeePaise) * charges.gstServicesPercent / 100);
  const taxPaise = gstFoodPaise + gstServicesPaise;
  const normalizedCoupon = couponCode?.trim().toUpperCase() || null;
  let discountPaise = 0;

  if (normalizedCoupon) {
    const offer = await client.query<OfferRow>(
      `select code, discount_type, discount_value, min_order_paise
       from offers
       where code = $1
         and is_active = true
         and starts_at <= now()
         and (ends_at is null or ends_at >= now())`,
      [normalizedCoupon]
    );
    const activeOffer = offer.rows[0];
    if (!activeOffer) {
      return { error: "Coupon is not active or does not exist" };
    }
    if (subtotalPaise < Number(activeOffer.min_order_paise)) {
      return { error: `Coupon requires a minimum order of ${Number(activeOffer.min_order_paise)} paise` };
    }
    discountPaise = activeOffer.discount_type === "flat"
      ? Number(activeOffer.discount_value)
      : Math.round(subtotalPaise * Number(activeOffer.discount_value) / 100);
  }

  const totalBeforeDiscount = subtotalPaise + taxPaise + platformFeePaise + deliveryFeePaise + packagingPaise + tipPaise;
  discountPaise = Math.min(discountPaise, totalBeforeDiscount);
  return {
    subtotalPaise,
    taxPaise,
    gstFoodPaise,
    gstServicesPaise,
    platformFeePaise,
    deliveryFeePaise,
    packagingPaise,
    tipPaise,
    discountPaise,
    totalPaise: totalBeforeDiscount - discountPaise,
    couponCode: normalizedCoupon
  };
}

async function insertOrderItems(client: PoolClient, orderId: string, items: OrderItemInput[]) {
  for (const item of items) {
    await client.query(
      `insert into order_items (order_id, name, quantity, price_paise, modifiers, menu_item_id)
       values ($1, $2, $3, $4, $5::jsonb, $6)`,
      [orderId, item.name, item.quantity, item.pricePaise, JSON.stringify(item.modifiers), item.menuItemId ?? null]
    );
  }
}

/**
 * Server-authoritative repricing. For any line carrying menuItemId, recompute the
 * unit price from the DB (variant base + size-aware option deltas) and validate the
 * selection against group rules. Lines without menuItemId pass through unchanged
 * (legacy/reorder/dine-in paths). Returns repriced items or a user-facing error.
 */
async function repriceItems(client: PoolClient, items: OrderItemInput[]): Promise<{ items: OrderItemInput[] } | { error: string }> {
  const out: OrderItemInput[] = [];
  for (const item of items) {
    if (!item.menuItemId) { out.push(item); continue; }

    const mi = await client.query<{ price_paise: number }>("select price_paise from menu_items where id = $1 and is_available = true", [item.menuItemId]);
    if (!mi.rows[0]) return { error: `"${item.name}" is no longer available` };
    let base = Number(mi.rows[0].price_paise);

    if (item.variantId) {
      const v = await client.query<{ base_price_paise: number }>(
        "select base_price_paise from menu_item_variants where id = $1 and menu_item_id = $2",
        [item.variantId, item.menuItemId]
      );
      if (!v.rows[0]) return { error: `Invalid size for "${item.name}"` };
      base = Number(v.rows[0].base_price_paise);
    }

    const optIds = item.optionIds ?? [];
    const mods: { name: string; pricePaise: number }[] = [];
    const perGroup = new Map<string, number>();
    let addons = 0;

    if (optIds.length) {
      const opts = await client.query<{ id: string; name: string; price_delta_paise: number; group_id: string; variant_delta: number | null; menu_item_id: string }>(
        `select o.id, o.name, o.price_delta_paise, o.group_id, g.menu_item_id,
                (select price_delta_paise from menu_item_option_prices p where p.option_id = o.id and p.variant_id = $2::uuid) as variant_delta
         from menu_item_options o
         join menu_item_option_groups g on g.id = o.group_id
         where o.id = any($1::uuid[]) and o.is_available = true`,
        [optIds, item.variantId ?? null]
      );
      if (opts.rows.length !== optIds.length) return { error: `An option for "${item.name}" is unavailable` };
      for (const o of opts.rows) {
        if (o.menu_item_id !== item.menuItemId) return { error: `Invalid option for "${item.name}"` };
        const delta = o.variant_delta != null ? Number(o.variant_delta) : Number(o.price_delta_paise);
        addons += delta;
        mods.push({ name: o.name, pricePaise: delta });
        perGroup.set(o.group_id, (perGroup.get(o.group_id) ?? 0) + 1);
      }
    }

    // Validate group selection rules.
    const groups = await client.query<{ id: string; name: string; min_select: number; max_select: number; is_required: boolean }>(
      "select id, name, min_select, max_select, is_required from menu_item_option_groups where menu_item_id = $1",
      [item.menuItemId]
    );
    for (const g of groups.rows) {
      const n = perGroup.get(g.id) ?? 0;
      const min = g.is_required ? Math.max(1, Number(g.min_select)) : Number(g.min_select);
      if (n < min) return { error: `Please choose ${g.name} for "${item.name}"` };
      if (n > Number(g.max_select)) return { error: `Too many selections in ${g.name} for "${item.name}"` };
    }

    // Preserve cooking-note modifiers (no price); option modifiers come from the DB.
    for (const m of item.modifiers) {
      if (/^note:/i.test(m.name)) mods.push({ name: m.name, pricePaise: 0 });
    }

    out.push({ ...item, pricePaise: base, modifiers: mods });
  }
  return { items: out };
}

orderRoutes.use(requireAuth);

// Email the invoice for an order. Customer (owner), the restaurant owner, or an
// admin may trigger it. Invoices also auto-send on delivery/pickup completion.
orderRoutes.post("/:id/invoice", async (req, res, next) => {
  try {
    const own = await query<{ customer_id: string; restaurant_id: string }>(
      `select customer_id, restaurant_id from orders where id = $1`,
      [routeParam(req.params.id)]
    );
    const order = own.rows[0];
    if (!order) return res.status(404).json({ error: "Order not found" });
    const role = req.user!.role;
    const isOwnerCustomer = order.customer_id === req.user!.id;
    const isAdmin = role === "admin" || role === "super_admin";
    const isRestaurant = role === "restaurant" && (await query(
      "select 1 from restaurants where id = $1 and owner_id = $2", [order.restaurant_id, req.user!.id]
    )).rows.length > 0;
    if (!isOwnerCustomer && !isAdmin && !isRestaurant) {
      return res.status(403).json({ error: "Forbidden" });
    }
    const result = await sendInvoiceEmail(routeParam(req.params.id));
    if (!result.sent && result.reason === "no_customer_email") {
      return res.status(400).json({ error: "No email on file for this order's customer. Add an email in Profile first." });
    }
    res.json(result);
  } catch (error) {
    next(error);
  }
});

orderRoutes.post("/", requireRole("customer", "admin"), async (req, res, next) => {
  try {
    const body = z.object({
      restaurantId: z.string().uuid(),
      orderType: z.enum(["delivery", "pickup", "dine_in", "quick_dine_in"]).default("delivery"),
      partySize: z.number().int().min(1).max(20).optional(),
      scheduledAt: z.string().datetime().optional(),
      deliveryAddress: z.string().min(5).optional(),
      deliveryLat: z.number().optional(),
      deliveryLng: z.number().optional(),
      couponCode: z.string().trim().min(2).max(32).optional(),
      notes: z.string().trim().max(500).optional(),
      tipPaise: z.number().int().min(0).max(100000).optional(),
      deliveryInstructions: z.string().trim().max(300).optional(),
      walletApplyPaise: z.number().int().min(0).optional(),
      // Chosen at checkout; drives refund behavior on cancel (cash methods have
      // collected nothing up front, so only the wallet portion is refundable).
      paymentMethod: z.enum(["cod", "cop", "coc", "phonepe", "paytm", "razorpay"]).optional(),
      items: z.array(orderItemInput).default([])
    }).parse(req.body);

    if (body.orderType === "delivery" && !body.deliveryAddress) {
      return res.status(400).json({ error: "Delivery address is required for delivery orders" });
    }
    if (body.orderType === "dine_in" && !body.partySize) {
      return res.status(400).json({ error: "Party size is required for dine-in orders" });
    }
    if (body.orderType !== "dine_in" && body.items.length === 0) {
      return res.status(400).json({ error: "At least one item is required" });
    }
    if (body.orderType === "quick_dine_in" && body.items.length === 0) {
      return res.status(400).json({ error: "At least one item is required for quick dine-in" });
    }

    // Enforce per-restaurant order-type capability — a restaurant only receives
    // order types it has been onboarded for (configured in the KREW app).
    const orderTypeColumn = {
      delivery: "supports_delivery",
      pickup: "supports_pickup",
      dine_in: "supports_dine_in",
      quick_dine_in: "supports_quick_dine_in"
    }[body.orderType];
    const capability = await query<{ supported: boolean; packaging_charge_paise: number; is_active: boolean }>(
      `select ${orderTypeColumn} as supported, packaging_charge_paise, is_active from restaurants where id = $1`,
      [body.restaurantId]
    );
    if (!capability.rows[0]) {
      return res.status(404).json({ error: "Restaurant not found" });
    }
    // Restaurant must be open (toggled Open in KREW) to accept orders. Guards the
    // deep-link / stale-cart path where a closed restaurant is still browsable.
    if (!capability.rows[0].is_active) {
      return res.status(409).json({ error: "This restaurant is currently closed to receive orders" });
    }
    // Date-effective per-restaurant charges (admin Charges screen).
    // Packaging applies to delivery/pickup; rider tip only to delivery.
    const charges = await resolveCharges(body.restaurantId);
    const packagingPaise = (body.orderType === "delivery" || body.orderType === "pickup")
      ? charges.packagingPaise : 0;
    const tipPaise = body.orderType === "delivery" ? (body.tipPaise ?? 0) : 0;
    if (!capability.rows[0].supported) {
      return res.status(400).json({ error: "This restaurant does not offer this order type" });
    }

    const idempotencyKey = req.header("idempotency-key");
    const requestHash = hashRequestBody(body);
    if (idempotencyKey) {
      const existing = await query<{ request_hash: string; response_status: number; response_body: unknown }>(
        `select request_hash, response_status, response_body
         from idempotency_keys
         where key = $1 and user_id = $2 and scope = 'order:create'`,
        [idempotencyKey, req.user!.id]
      );
      if (existing.rows[0]) {
        if (existing.rows[0].request_hash !== requestHash) {
          return res.status(409).json({ error: "Idempotency key was already used with a different order request" });
        }
        return res.status(existing.rows[0].response_status).json(existing.rows[0].response_body);
      }
    }

    const isDineIn = body.orderType === "dine_in";
    const isQuickDineIn = body.orderType === "quick_dine_in";
    const initialStatus = isDineIn ? "table_requested" : "created";

    const result = await transaction(async client => {
      const repriced = await repriceItems(client, body.items);
      if ("error" in repriced) {
        return { statusCode: 400, body: { error: repriced.error } };
      }
      const orderItems = repriced.items;
      const pricing = await priceOrder(client, orderItems, body.couponCode, body.orderType, { packagingPaise, tipPaise, charges });
      if ("error" in pricing) {
        return { statusCode: 400, body: { error: pricing.error } };
      }

      // Wallet redemption: apply requested credit, capped at the live balance
      // and the order total. Row-locked so concurrent orders can't double-spend.
      let walletAppliedPaise = 0;
      const walletRequested = Math.max(0, body.walletApplyPaise ?? 0);
      if (walletRequested > 0) {
        await client.query(
          `insert into wallet_accounts (user_id) values ($1) on conflict (user_id) do nothing`,
          [req.user!.id]
        );
        const bal = await client.query<{ balance_paise: number }>(
          "select balance_paise from wallet_accounts where user_id = $1 for update",
          [req.user!.id]
        );
        const available = Number(bal.rows[0]?.balance_paise ?? 0);
        walletAppliedPaise = Math.min(walletRequested, available, pricing.totalPaise);
        if (walletAppliedPaise > 0) {
          await client.query(
            `update wallet_accounts set balance_paise = balance_paise - $2, updated_at = now()
             where user_id = $1`,
            [req.user!.id, walletAppliedPaise]
          );
        }
      }

      const order = await client.query<{ id: string; estimated_delivery_at: string }>(
        `insert into orders (
           customer_id, restaurant_id, status, order_type, total_paise, subtotal_paise,
           tax_paise, gst_food_paise, gst_services_paise, platform_fee_paise, delivery_fee_paise, discount_paise,
           coupon_code, delivery_address, delivery_lat, delivery_lng,
           party_size, scheduled_at, notes,
           tip_paise, packaging_paise, delivery_instructions, wallet_applied_paise, payment_method,
           auto_cancel_at, estimated_delivery_at
         )
         values ($1, $2, $3::order_status, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17,
           $18, $19, $20, $21, $22, $23, $24,
           now() + interval '10 minutes', now() + interval '45 minutes')
         returning id, estimated_delivery_at`,
        [
          req.user!.id,
          body.restaurantId,
          initialStatus,
          body.orderType,
          pricing.totalPaise,
          pricing.subtotalPaise,
          pricing.taxPaise,
          pricing.gstFoodPaise,
          pricing.gstServicesPaise,
          pricing.platformFeePaise,
          pricing.deliveryFeePaise,
          pricing.discountPaise,
          pricing.couponCode,
          body.deliveryAddress ?? null,
          body.deliveryLat ?? null,
          body.deliveryLng ?? null,
          body.partySize ?? null,
          body.scheduledAt ?? null,
          body.notes ?? null,
          tipPaise,
          packagingPaise,
          body.deliveryInstructions ?? null,
          walletAppliedPaise,
          body.paymentMethod ?? null,
        ]
      );

      // Ledger entry for the wallet spend (negative amount, keyed to the order).
      if (walletAppliedPaise > 0) {
        await client.query(
          `insert into wallet_transactions (user_id, type, amount_paise, reference_type, reference_id, status)
           values ($1, 'adjustment', $2, 'order_wallet_spend', $3, 'posted')`,
          [req.user!.id, -walletAppliedPaise, order.rows[0].id]
        );
      }

      await insertOrderItems(client, order.rows[0].id, orderItems);

      await client.query(
        `insert into order_status_history (order_id, status, changed_by, note)
         values ($1, $2::order_status, $3, $4)`,
        [order.rows[0].id, initialStatus, req.user!.id, isDineIn ? "Dine-in table requested" : isQuickDineIn ? "Quick dine-in order placed" : "Order placed"]
      );

      // Notify restaurant of new order
      const restaurant = await client.query<{ owner_id: string; name: string }>(
        "select owner_id, name from restaurants where id = $1",
        [body.restaurantId]
      );
      if (restaurant.rows[0]?.owner_id) {
        if (isDineIn) {
          const slotLabel = body.scheduledAt
            ? new Date(body.scheduledAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })
            : "ASAP";
          sendPushToUser(
            restaurant.rows[0].owner_id,
            "New Dine-In Request!",
            `Party of ${body.partySize} — arrival ${slotLabel}. Confirm or decline within 15 min.`,
            { orderId: order.rows[0].id, type: "dine_in_table_request" }
          ).catch(() => {});
        } else if (isQuickDineIn) {
          sendPushToUser(
            restaurant.rows[0].owner_id,
            "⚡ Quick Dine-In Order!",
            `New quick order placed — prepare and serve at table.`,
            { orderId: order.rows[0].id, type: "quick_dine_in_new" }
          ).catch(() => {});
        } else if (body.orderType === "pickup") {
          sendPushToUser(
            restaurant.rows[0].owner_id,
            "🛍️ New Pickup Order!",
            `New pickup order received. Accept to start preparing.`,
            { orderId: order.rows[0].id, type: "pickup_new" }
          ).catch(() => {});
        } else {
          sendPushToUser(
            restaurant.rows[0].owner_id,
            "🛵 New Delivery Order!",
            `New delivery order received. Accept to start preparing.`,
            { orderId: order.rows[0].id, type: "delivery_new" }
          ).catch(() => {});
        }
      }

      return { statusCode: 201, body: { id: order.rows[0].id, ...pricing, walletAppliedPaise, amountPayablePaise: pricing.totalPaise - walletAppliedPaise, status: initialStatus, estimatedDeliveryAt: order.rows[0].estimated_delivery_at } };
    });

    if (idempotencyKey) {
      await query(
        `insert into idempotency_keys (key, user_id, scope, request_hash, response_status, response_body)
         values ($1, $2, 'order:create', $3, $4, $5)
         on conflict (key, user_id, scope) do nothing`,
        [idempotencyKey, req.user!.id, requestHash, result.statusCode, result.body]
      );
    }

    res.status(result.statusCode).json(result.body);
  } catch (error) {
    next(error);
  }
});

orderRoutes.get("/", async (req, res, next) => {
  try {
    const isAdmin = req.user!.role === "admin" || req.user!.role === "super_admin";
    const result = await query(
      `select o.*, r.name as restaurant_name, r.address as restaurant_address,
              r.lat as restaurant_lat, r.lng as restaurant_lng
       from orders o
       left join restaurants r on r.id = o.restaurant_id
       where $2::boolean
          or o.customer_id = $1 or o.driver_id = $1 or o.restaurant_id in (
         select id from restaurants where owner_id = $1
       )
       order by o.created_at desc`,
      [req.user!.id, isAdmin]
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

orderRoutes.post("/auto-cancel", requireRole("admin", "super_admin"), async (_req, res, next) => {
  try {
    const cancelled = await query<{ id: string }>(
      `update orders
       set status = 'cancelled',
           cancellation_reason = 'Restaurant did not accept before auto-cancel deadline',
           cancelled_at = now(),
           updated_at = now()
       where status = 'created'
         and auto_cancel_at <= now()
       returning id`
    );

    for (const order of cancelled.rows) {
      await recordStatusHistory(order.id, "cancelled", null, "Auto-cancelled because restaurant did not accept");
      await createRefundForPaidOrder(order.id, "Auto-cancel refund: restaurant did not accept");
      emitOrderUpdate(order.id, { id: order.id, status: "cancelled" });
    }

    res.json({ cancelled: cancelled.rows.length, orderIds: cancelled.rows.map(order => order.id) });
  } catch (error) {
    next(error);
  }
});

orderRoutes.get("/available", requireRole("driver", "admin", "super_admin", "delivery_admin"), async (req, res, next) => {
  try {
    // A restaurant-owned driver only sees that restaurant's orders (Model 1).
    // Unaffiliated drivers/admins (owner_restaurant_id null) see all.
    const me = await query<{ owner_restaurant_id: string | null }>(
      "select owner_restaurant_id from users where id = $1",
      [req.user!.id]
    );
    const ownRestaurantId = me.rows[0]?.owner_restaurant_id ?? null;
    const result = await query(
      `select o.id, o.status, o.total_paise, o.delivery_address, o.delivery_lat, o.delivery_lng,
              r.name as restaurant_name, r.address as restaurant_address, r.lat as restaurant_lat, r.lng as restaurant_lng
       from orders o
       left join restaurants r on r.id = o.restaurant_id
       where o.driver_id is null
         and o.status in ('accepted', 'ready')
         and ($1::uuid is null or o.restaurant_id = $1)
       order by o.created_at asc
       limit 25`,
      [ownRestaurantId]
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

orderRoutes.get("/:id", async (req, res, next) => {
  try {
    const [order, items, history] = await Promise.all([
      query(
        `select o.*, d.phone as driver_phone, d.name as driver_name,
                r.name as restaurant_name,
                coalesce(c.name, nullif(trim(coalesce(c.first_name,'') || ' ' || coalesce(c.last_name,'')), '')) as customer_name,
                c.phone as customer_phone
         from orders o
         left join users d on d.id = o.driver_id
         left join users c on c.id = o.customer_id
         left join restaurants r on r.id = o.restaurant_id
         where o.id = $1
           and (o.customer_id = $2 or o.driver_id = $2 or $3::text in ('admin', 'super_admin', 'delivery_admin')
             or o.restaurant_id in (select id from restaurants where owner_id = $2))`,
        [req.params.id, req.user!.id, req.user!.role]
      ),
      query("select * from order_items where order_id = $1 order by id", [req.params.id]),
      query("select * from order_status_history where order_id = $1 order by created_at", [req.params.id])
    ]);

    if (!order.rows[0]) {
      return res.status(404).json({ error: "Order not found" });
    }

    let ordersAhead = 0;
    const o = order.rows[0];
    if (o.restaurant_id && ["accepted", "preparing", "ready"].includes(o.status)) {
      const ahead = await query<{ count: string }>(
        `select count(*)::integer as count from orders
         where restaurant_id = $1 and id != $2
           and status in ('accepted', 'preparing')
           and created_at < $3`,
        [o.restaurant_id, req.params.id, o.created_at]
      );
      ordersAhead = Number(ahead.rows[0]?.count ?? 0);
    }

    res.json({ ...order.rows[0], items: items.rows, history: history.rows, orders_ahead: ordersAhead });
  } catch (error) {
    next(error);
  }
});

orderRoutes.patch("/:id/table", requireRole("customer"), async (req, res, next) => {
  try {
    const { tableNumber } = z.object({
      tableNumber: z.string().min(1).max(20)
    }).parse(req.body);

    const result = await query(
      `update orders
       set table_number = $1, updated_at = now()
       where id = $2
         and customer_id = $3
         and order_type = 'quick_dine_in'
         and status in ('created', 'preparing', 'ready')
       returning id, table_number, status`,
      [tableNumber, req.params.id, req.user!.id]
    );

    if (!result.rows[0]) {
      return res.status(404).json({ error: "Order not found or table cannot be set" });
    }

    emitOrderUpdate(routeParam(req.params.id), { id: routeParam(req.params.id), table_number: tableNumber });
    res.json({ tableNumber, orderId: routeParam(req.params.id) });
  } catch (error) {
    next(error);
  }
});

// Cart-ready snapshot of a past order — for the "reorder → checkout" flow. Unlike
// POST /:id/reorder (which creates a 'created' order immediately, bypassing
// payment), this returns the line items + restaurant + capabilities + effective
// charges so the client can rebuild the cart and route the user through the
// normal Checkout + payment screen. Creates nothing.
orderRoutes.get("/:id/reorder-items", requireRole("customer", "admin", "super_admin"), async (req, res, next) => {
  try {
    const source = await query<{
      restaurant_id: string;
      restaurant_name: string;
      packaging_charge_paise: number;
      supports_delivery: boolean;
      supports_pickup: boolean;
      supports_dine_in: boolean;
      supports_quick_dine_in: boolean;
    }>(
      `select o.restaurant_id, r.name as restaurant_name, r.packaging_charge_paise,
              r.supports_delivery, r.supports_pickup, r.supports_dine_in, r.supports_quick_dine_in
       from orders o
       join restaurants r on r.id = o.restaurant_id
       where o.id = $1
         and (o.customer_id = $2 or $3::text in ('admin', 'super_admin'))`,
      [req.params.id, req.user!.id, req.user!.role]
    );
    const src = source.rows[0];
    if (!src) return res.status(404).json({ error: "Original order not found" });

    // Pull items and, where the menu item still exists, its veg flag + photo so
    // the rebuilt cart lines look identical to browsing the menu. menu_item_id is
    // nullable (SET NULL when a menu item is deleted) — those lines still reprice
    // by name at checkout, exactly like the POST /reorder path.
    const items = await query<{
      menu_item_id: string | null;
      name: string;
      quantity: number;
      price_paise: number;
      modifiers: unknown;
      is_veg: boolean | null;
      photo_url: string | null;
    }>(
      `select oi.menu_item_id, oi.name, oi.quantity, oi.price_paise, oi.modifiers,
              mi.is_veg, mi.photo_url
       from order_items oi
       left join menu_items mi on mi.id = oi.menu_item_id
       where oi.order_id = $1
       order by oi.name asc`,
      [req.params.id]
    );
    if (items.rows.length === 0) {
      return res.status(400).json({ error: "This order has no items to reorder." });
    }

    const charges = await resolveCharges(src.restaurant_id);
    res.json({
      restaurantId: src.restaurant_id,
      restaurantName: src.restaurant_name,
      supports: {
        delivery: src.supports_delivery,
        pickup: src.supports_pickup,
        dine_in: src.supports_dine_in,
        quick_dine_in: src.supports_quick_dine_in,
      },
      packagingPaise: charges.packagingPaise,
      charges: {
        gstFoodPercent: charges.gstFoodPercent,
        gstServicesPercent: charges.gstServicesPercent,
        deliveryFeePaise: charges.deliveryFeePaise,
        freeDeliveryAbovePaise: charges.deliveryFreeAbovePaise,
        platformFeePaise: charges.platformFeePaise,
        platformMinPaise: charges.platformMinPaise,
      },
      items: items.rows.map(i => ({
        menuItemId: i.menu_item_id,
        name: i.name,
        quantity: Number(i.quantity),
        pricePaise: Number(i.price_paise),
        isVeg: i.is_veg ?? undefined,
        photoUrl: i.photo_url ?? undefined,
        modifiers: Array.isArray(i.modifiers) ? i.modifiers : [],
      })),
    });
  } catch (error) {
    next(error);
  }
});

orderRoutes.post("/:id/reorder", requireRole("customer", "admin", "super_admin"), async (req, res, next) => {
  try {
    const original = await query<{
      restaurant_id: string;
      delivery_address: string;
      delivery_lat: string;
      delivery_lng: string;
    }>(
      `select restaurant_id, delivery_address, delivery_lat, delivery_lng
       from orders
       where id = $1
         and (customer_id = $2 or $3::text in ('admin', 'super_admin'))`,
      [req.params.id, req.user!.id, req.user!.role]
    );
    const source = original.rows[0];
    if (!source) {
      return res.status(404).json({ error: "Original order not found" });
    }

    // Reorder re-creates a delivery order — only allow it if the restaurant still offers delivery.
    const capability = await query<{ supported: boolean }>(
      "select supports_delivery as supported from restaurants where id = $1",
      [source.restaurant_id]
    );
    if (!capability.rows[0]?.supported) {
      return res.status(400).json({ error: "This restaurant no longer offers delivery. Browse the menu to place a new order." });
    }

    const items = await query<{ name: string; quantity: number; price_paise: number; modifiers: unknown }>(
      "select name, quantity, price_paise, modifiers from order_items where order_id = $1",
      [req.params.id]
    );
    const orderItems: OrderItemInput[] = items.rows.map(item => ({
      name: item.name,
      quantity: Number(item.quantity),
      pricePaise: Number(item.price_paise),
      modifiers: Array.isArray(item.modifiers)
        ? item.modifiers.map(modifier => cartModifierInput.parse(modifier))
        : []
    }));

    const reorderCharges = await resolveCharges(source.restaurant_id);
    const created = await transaction(async client => {
      const pricing = await priceOrder(client, orderItems, undefined, "delivery", { charges: reorderCharges });
      if ("error" in pricing) {
        return { statusCode: 400, body: { error: pricing.error } };
      }
      const order = await client.query<{ id: string; estimated_delivery_at: string }>(
        `insert into orders (
           customer_id, restaurant_id, status, total_paise, subtotal_paise,
           tax_paise, gst_food_paise, gst_services_paise, platform_fee_paise, delivery_fee_paise, discount_paise,
           coupon_code, delivery_address, delivery_lat, delivery_lng,
           auto_cancel_at, estimated_delivery_at
         )
         values ($1, $2, 'created', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, now() + interval '10 minutes', now() + interval '45 minutes')
         returning id, estimated_delivery_at`,
        [
          req.user!.id,
          source.restaurant_id,
          pricing.totalPaise,
          pricing.subtotalPaise,
          pricing.taxPaise,
          pricing.gstFoodPaise,
          pricing.gstServicesPaise,
          pricing.platformFeePaise,
          pricing.deliveryFeePaise,
          pricing.discountPaise,
          pricing.couponCode,
          source.delivery_address,
          source.delivery_lat,
          source.delivery_lng
        ]
      );

      await insertOrderItems(client, order.rows[0].id, orderItems);

      await client.query(
        `insert into order_status_history (order_id, status, changed_by, note)
         values ($1, 'created', $2, $3)`,
        [order.rows[0].id, req.user!.id, `Reordered from ${req.params.id}`]
      );

      return { statusCode: 201, body: { id: order.rows[0].id, ...pricing, status: "created", estimatedDeliveryAt: order.rows[0].estimated_delivery_at } };
    });

    res.status(created.statusCode).json(created.body);
  } catch (error) {
    next(error);
  }
});

orderRoutes.patch("/:id", requireRole("customer", "admin", "super_admin"), async (req, res, next) => {
  try {
    const orderId = routeParam(req.params.id);
    const body = z.object({
      deliveryAddress: z.string().min(5).optional(),
      deliveryLat: z.number().optional(),
      deliveryLng: z.number().optional(),
      couponCode: z.string().trim().min(2).max(32).optional(),
      items: z.array(orderItemInput).min(1).optional()
    }).parse(req.body);

    const result = await transaction(async client => {
      const current = await client.query<{ id: string; customer_id: string; restaurant_id: string; status: string; delivery_address: string; delivery_lat: string; delivery_lng: string }>(
        "select * from orders where id = $1 for update",
        [orderId]
      );
      const order = current.rows[0];

      if (!order) {
        return { statusCode: 404, body: { error: "Order not found" } };
      }
      if (req.user!.role === "customer" && order.customer_id !== req.user!.id) {
        return { statusCode: 403, body: { error: "Forbidden" } };
      }
      if (order.status !== "created") {
        return { statusCode: 409, body: { error: "Order can only be edited before restaurant confirmation" } };
      }

      const pricing = body.items
        ? await priceOrder(client, body.items, body.couponCode, "delivery", { charges: await resolveCharges(order.restaurant_id) })
        : null;
      if (pricing && "error" in pricing) {
        return { statusCode: 400, body: { error: pricing.error } };
      }
      const updated = await client.query(
        `update orders
         set delivery_address = coalesce($1, delivery_address),
             delivery_lat = coalesce($2, delivery_lat),
             delivery_lng = coalesce($3, delivery_lng),
             total_paise = coalesce($4, total_paise),
             subtotal_paise = coalesce($5, subtotal_paise),
             tax_paise = coalesce($6, tax_paise),
             gst_food_paise = coalesce($7, gst_food_paise),
             gst_services_paise = coalesce($8, gst_services_paise),
             platform_fee_paise = coalesce($9, platform_fee_paise),
             delivery_fee_paise = coalesce($10, delivery_fee_paise),
             discount_paise = coalesce($11, discount_paise),
             coupon_code = coalesce($12, coupon_code),
             updated_at = now()
         where id = $13
         returning *`,
        [
          body.deliveryAddress ?? null,
          body.deliveryLat ?? null,
          body.deliveryLng ?? null,
          pricing && !("error" in pricing) ? pricing.totalPaise : null,
          pricing && !("error" in pricing) ? pricing.subtotalPaise : null,
          pricing && !("error" in pricing) ? pricing.taxPaise : null,
          pricing && !("error" in pricing) ? pricing.gstFoodPaise : null,
          pricing && !("error" in pricing) ? pricing.gstServicesPaise : null,
          pricing && !("error" in pricing) ? pricing.platformFeePaise : null,
          pricing && !("error" in pricing) ? pricing.deliveryFeePaise : null,
          pricing && !("error" in pricing) ? pricing.discountPaise : null,
          pricing && !("error" in pricing) ? pricing.couponCode : null,
          orderId
        ]
      );

      if (body.items) {
        await client.query("delete from order_items where order_id = $1", [orderId]);
        await insertOrderItems(client, orderId, body.items);
      }

      await client.query(
        `insert into order_status_history (order_id, status, changed_by, note)
         values ($1, 'created', $2, 'Order edited before confirmation')`,
        [orderId, req.user!.id]
      );

      return { statusCode: 200, body: updated.rows[0] };
    });

    if (result.statusCode === 200) {
      emitOrderUpdate(orderId, result.body);
    }
    res.status(result.statusCode).json(result.body);
  } catch (error) {
    next(error);
  }
});

orderRoutes.patch("/:id/assign", requireRole("driver", "admin"), async (req, res, next) => {
  try {
    // Only an order still waiting for a driver can be claimed. The status writeback
    // below sets 'accepted', so without this filter re-calling assign on an order
    // already in flight silently REWINDS it — a driver who re-tapped accept after
    // collecting the food sent a picked_up order back to accepted, and the
    // customer's tracking went backwards with it.
    const result = await query(
      `update orders
       set driver_id = $1,
           status = case when status = 'ready' then status else 'accepted' end,
           updated_at = now()
       where id = $2
         and (driver_id is null or driver_id = $1)
         and status in ('accepted', 'ready')
       returning *`,
      [req.user!.id, req.params.id]
    );

    if (!result.rows[0]) {
      const state = await query<{ status: string; driver_id: string | null }>(
        "select status::text as status, driver_id from orders where id = $1",
        [req.params.id]
      );
      const row = state.rows[0];
      if (!row) return res.status(404).json({ error: "Order not found" });
      if (row.driver_id && row.driver_id !== req.user!.id) {
        return res.status(409).json({ error: "Order is already assigned to another delivery partner" });
      }
      return res.status(409).json({ error: `Order is no longer available to claim (it is ${row.status})` });
    }

    emitOrderUpdate(routeParam(req.params.id), result.rows[0]);
    await recordStatusHistory(routeParam(req.params.id), result.rows[0].status, req.user!.id, "Delivery partner assigned");
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

orderRoutes.post("/:id/cancel", requireRole("customer", "restaurant", "admin", "super_admin"), async (req, res, next) => {
  try {
    const body = z.object({
      reason: z.string().min(3).max(500)
    }).parse(req.body);

    const result = await transaction(async client => {
      const current = await client.query<{ id: string; customer_id: string; restaurant_id: string; status: string; created_at: string; total_paise: number }>(
        "select * from orders where id = $1 for update",
        [req.params.id]
      );
      const order = current.rows[0];

      if (!order) {
        return { statusCode: 404, body: { error: "Order not found" } };
      }

      const allowed = await canCancelOrder(order, req.user!.id, req.user!.role);
      if (!allowed.ok) {
        return { statusCode: 409, body: { error: allowed.reason } };
      }

      const updated = await client.query(
        `update orders
         set status = 'cancelled',
             cancellation_reason = $1,
             cancelled_by = $2,
             cancelled_at = now(),
             updated_at = now()
         where id = $3
         returning *`,
        [body.reason, req.user!.id, req.params.id]
      );

      await client.query(
        `insert into order_status_history (order_id, status, changed_by, note)
         values ($1, 'cancelled', $2, $3)`,
        [req.params.id, req.user!.id, body.reason]
      );

      return { statusCode: 200, body: updated.rows[0] };
    });

    if (result.statusCode === 200) {
      // Refund AFTER the cancel transaction commits — createRefund uses its own
      // pool connections, and its refunds insert takes an FK share-lock on the
      // orders row the transaction just updated. Calling it inside the
      // transaction deadlocks the pool (tx waits on refund in JS, refund waits
      // on tx in Postgres) and wedged the whole backend. Post-commit is also
      // correct: no wallet credit for a cancel that rolled back, and a failed
      // refund never un-cancels the order (it logs refund_skipped for admin).
      await createRefundForPaidOrder(routeParam(req.params.id), body.reason);
      emitOrderUpdate(routeParam(req.params.id), result.body);
      const cancelledBy = result.body.cancelled_by;
      const customerId = result.body.customer_id;
      if (customerId && cancelledBy !== customerId) {
        sendPushToUser(
          customerId,
          "Order Cancelled",
          result.body.cancellation_reason ?? "Your order was cancelled by the restaurant.",
          { orderId: routeParam(req.params.id), type: "order_cancelled" }
        ).catch(() => {});
      }
    }
    res.status(result.statusCode).json(result.body);
  } catch (error) {
    next(error);
  }
});

/**
 * Allowed next statuses for PATCH /orders/:id/status, keyed by current status.
 *
 * Without this, the endpoint validated only the enum and ownership — never the
 * order's current state. A driver could mark an order `delivered` that was never
 * picked up and be paid for it, walk a delivered order backwards, or push it to
 * `cancelled` (which POST /orders/:id/cancel correctly refuses them).
 *
 * The graph is deliberately permissive on forward moves and strict on the two
 * things that cost money or lie to the customer: `delivered` is reachable only
 * after the food is actually with the driver, and terminal states are final.
 * `accepted -> picked_up` is legitimate: the driver self-assigns off
 * /orders/available (which leaves the order `accepted`) and collects directly,
 * without the restaurant having pressed Preparing/Ready.
 *
 * Statuses driven by their own endpoints (table_confirmed, deposit_paid,
 * dine_in_arrived, bill_sent, completed, on_the_way) are not reachable through
 * this route; from those states only a cancellation makes sense here.
 */
const STATUS_FLOW: Record<string, string[]> = {
  created:          ["accepted", "cancelled"],
  accepted:         ["preparing", "ready", "picked_up", "cancelled"],
  preparing:        ["ready", "picked_up", "cancelled"],
  ready:            ["picked_up", "out_for_delivery", "cancelled"],
  on_the_way:       ["picked_up", "cancelled"],
  picked_up:        ["out_for_delivery", "delivered"],
  out_for_delivery: ["delivered"],
  table_requested:  ["cancelled"],
  table_confirmed:  ["cancelled"],
  deposit_paid:     ["cancelled"],
  dine_in_arrived:  ["cancelled"],
  bill_sent:        ["cancelled"],
  // Terminal — nothing leaves these.
  delivered:        [],
  completed:        [],
  cancelled:        [],
};

orderRoutes.patch("/:id/status", requireRole("restaurant", "driver", "admin"), async (req, res, next) => {
  try {
    const body = z.object({
      status: z.enum(["accepted", "preparing", "ready", "picked_up", "out_for_delivery", "delivered", "cancelled"])
    }).parse(req.body);

    // Read the current status under the same ownership predicate the update
    // below uses, so an unauthorised caller still gets 404 and learns nothing.
    const current = await query<{ status: string }>(
      `select status::text as status
         from orders
        where id = $1
          and ($2::text <> 'driver' or driver_id = $3)
          and ($2::text <> 'restaurant' or restaurant_id in (select id from restaurants where owner_id = $3))`,
      [routeParam(req.params.id), req.user!.role, req.user!.id]
    );
    if (!current.rows[0]) {
      return res.status(404).json({ error: "Order not found, or not assigned to you" });
    }
    const from = current.rows[0].status;
    const isAdmin = req.user!.role === "admin";

    // A driver must not cancel here — POST /orders/:id/cancel refuses them, and
    // this route was the way around that.
    if (body.status === "cancelled" && req.user!.role === "driver") {
      return res.status(403).json({ error: "Drivers cannot cancel an order. Contact support or the restaurant." });
    }

    if (from === body.status) {
      // Idempotent re-send (clients retry); nothing to change, no side effects.
      const unchanged = await query(`select * from orders where id = $1`, [routeParam(req.params.id)]);
      return res.json(unchanged.rows[0]);
    }
    // Admins keep an override so ops can unstick a bad order, but it is recorded.
    if (!isAdmin && !(STATUS_FLOW[from] ?? []).includes(body.status)) {
      return res.status(409).json({
        error: `Cannot change an order from ${from} to ${body.status}`,
        allowed: STATUS_FLOW[from] ?? [],
      });
    }

    const etaInterval = body.status === "accepted" ? "45 minutes"
      : body.status === "preparing" ? "35 minutes"
      : body.status === "ready" ? "25 minutes"
      : body.status === "picked_up" ? "20 minutes"
      : body.status === "out_for_delivery" ? "10 minutes"
      : null;

    const result = await query(
      `update orders
       set status = $1::order_status,
           estimated_delivery_at = case
             when $2::boolean then coalesce(estimated_delivery_at, now() + $3::interval)
             when $4::boolean then now() + $3::interval
             else estimated_delivery_at
           end,
           updated_at = now()
       where id = $5
         and ($6::text <> 'driver' or driver_id = $7)
         and ($6::text <> 'restaurant' or restaurant_id in (select id from restaurants where owner_id = $7))
       returning *`,
      [
        body.status,
        etaInterval !== null && body.status !== "picked_up",
        etaInterval ? `${etaInterval}` : "0 minutes",
        body.status === "picked_up",
        req.params.id,
        req.user!.role,
        req.user!.id
      ]
    );

    if (!result.rows[0]) {
      return res.status(404).json({ error: "Order not found, or not assigned to you" });
    }

    emitOrderUpdate(routeParam(req.params.id), result.rows[0]);
    await recordStatusHistory(
      routeParam(req.params.id),
      body.status as string,
      req.user!.id,
      isAdmin && !(STATUS_FLOW[from] ?? []).includes(body.status)
        ? `Status changed from ${from} to ${body.status} (admin override)`
        : `Status changed to ${body.status}`
    );
    if (body.status === "delivered" && result.rows[0].driver_id) {
      await recordDriverEarning(result.rows[0].driver_id, routeParam(req.params.id), Number(result.rows[0].total_paise));
    }
    if (body.status === "delivered" && result.rows[0].customer_id) {
      const pts = Math.floor(Number(result.rows[0].total_paise) / 1000);
      if (pts > 0) awardLoyaltyPoints(result.rows[0].customer_id, pts, "order", routeParam(req.params.id), "Delivery completed").catch(() => {});
      checkAndAwardFirstOrderReferral(result.rows[0].customer_id).catch(() => {});
      sendInvoiceEmail(routeParam(req.params.id)).catch(() => {});
    }

    if (result.rows[0]?.customer_id) {
      const custId = result.rows[0].customer_id;
      const ordId = routeParam(req.params.id);
      const isPickup = result.rows[0].order_type === "pickup";
      if (body.status === "accepted" && isPickup) {
        // Pickup deposit (25%) is due once the restaurant confirms it can fulfill
        // the order — not at placement — so a reject never charges the customer.
        const depositPaise = pickupDeposit(Number(result.rows[0].total_paise));
        sendPushToUser(
          custId,
          "Order accepted ✅",
          `Your pickup is confirmed. 25% deposit (₹${Math.round(depositPaise / 100)}) applies; pay the remaining 75% at the counter.`,
          { orderId: ordId, type: "pickup_deposit_due" }
        ).catch(() => {});
      } else if (body.status === "preparing") {
        sendPushToUser(custId, "Being Prepared 👨‍🍳", "The restaurant has started preparing your order.", { orderId: ordId, type: "order_preparing" }).catch(() => {});
      } else if (body.status === "ready") {
        const title = isPickup ? "Ready for Pickup! 🛍️" : "Order Ready! 🎉";
        const msg = isPickup ? "Your order is ready. Head to the restaurant to collect it." : "Your order is packed and ready. A driver will pick it up soon.";
        sendPushToUser(custId, title, msg, { orderId: ordId, type: "order_ready" }).catch(() => {});
      } else if (body.status === "picked_up") {
        const title = isPickup ? "Order Collected! ✅" : "On the Way! 🛵";
        const msg = isPickup ? "Thanks for picking up your order. Enjoy your meal!" : "Your order has been picked up and is heading to you.";
        sendPushToUser(custId, title, msg, { orderId: ordId, type: "order_picked_up" }).catch(() => {});
      } else if (body.status === "delivered") {
        sendPushToUser(custId, "Delivered! 🎉", "Your order has arrived. Enjoy your meal!", { orderId: ordId, type: "order_delivered" }).catch(() => {});
      }
    }

    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

orderRoutes.post("/:id/on-my-way", requireRole("customer"), async (req, res, next) => {
  try {
    const result = await transaction(async client => {
      const current = await client.query<{
        id: string; customer_id: string; restaurant_id: string;
        order_type: string; status: string; total_paise: number;
      }>(
        "select id, customer_id, restaurant_id, order_type, status, total_paise from orders where id = $1 for update",
        [req.params.id]
      );
      const order = current.rows[0];
      if (!order) return { statusCode: 404, body: { error: "Order not found" } };
      if (order.customer_id !== req.user!.id) return { statusCode: 403, body: { error: "Forbidden" } };
      if (order.order_type !== "pickup") return { statusCode: 400, body: { error: "Not a pickup order" } };
      if (!["accepted", "preparing", "ready"].includes(order.status)) {
        const msg = order.status === "created"
          ? "Wait for the restaurant to accept your order first"
          : "Cannot notify — order is already completed or picked up";
        return { statusCode: 409, body: { error: msg } };
      }

      // Deposit (25%) was already taken at placement; "on my way" just starts the
      // kitchen. depositPaise/remainingPaise are returned for display only.
      const depositPaise = pickupDeposit(Number(order.total_paise));
      const remainingPaise = Number(order.total_paise) - depositPaise;

      await client.query(
        `update orders set status = 'on_the_way', on_the_way_at = now(),
           on_the_way_expires_at = now() + interval '45 minutes', updated_at = now()
         where id = $1`,
        [order.id]
      );
      await client.query(
        `insert into order_status_history (order_id, status, changed_by, note)
         values ($1, 'on_the_way', $2, 'Customer is on their way')`,
        [order.id, req.user!.id]
      );

      const restaurant = await client.query<{ owner_id: string; name: string }>(
        "select owner_id, name from restaurants where id = $1",
        [order.restaurant_id]
      );
      if (restaurant.rows[0]?.owner_id) {
        sendPushToUser(
          restaurant.rows[0].owner_id,
          "Customer On Their Way!",
          `Customer is ~10 min away. Please start preparation now.`,
          { orderId: order.id, type: "pickup_on_the_way" }
        ).catch(() => {});
      }

      return { statusCode: 200, body: { status: "on_the_way", depositPaise, remainingPaise, orderId: order.id } };
    });

    res.status(result.statusCode).json(result.body);
  } catch (error) {
    next(error);
  }
});

orderRoutes.post("/:id/arrived", requireRole("customer"), async (req, res, next) => {
  try {
    const result = await transaction(async client => {
      const current = await client.query<{
        id: string; customer_id: string; restaurant_id: string;
        order_type: string; status: string; total_paise: number;
      }>(
        "select id, customer_id, restaurant_id, order_type, status, total_paise from orders where id = $1 for update",
        [req.params.id]
      );
      const order = current.rows[0];
      if (!order) return { statusCode: 404, body: { error: "Order not found" } };
      if (order.customer_id !== req.user!.id) return { statusCode: 403, body: { error: "Forbidden" } };
      if (order.order_type !== "pickup") return { statusCode: 400, body: { error: "Not a pickup order" } };
      if (!["on_the_way", "preparing", "ready"].includes(order.status)) {
        return { statusCode: 409, body: { error: "Please tap 'I\\'m on my way' first" } };
      }

      // 75% remaining is collected on arrival (25% deposit was paid at placement).
      const depositPaise = pickupDeposit(Number(order.total_paise));
      const remainingPaise = Number(order.total_paise) - depositPaise;

      await client.query(
        `update orders set status = 'picked_up', updated_at = now() where id = $1`,
        [order.id]
      );
      await client.query(
        `insert into order_status_history (order_id, status, changed_by, note)
         values ($1, 'picked_up', $2, 'Customer arrived and collected order')`,
        [order.id, req.user!.id]
      );

      const restaurant = await client.query<{ owner_id: string }>(
        "select owner_id from restaurants where id = $1",
        [order.restaurant_id]
      );
      if (restaurant.rows[0]?.owner_id) {
        sendPushToUser(
          restaurant.rows[0].owner_id,
          "Customer Has Arrived",
          "Customer is at the counter. Please hand over the order.",
          { orderId: order.id, type: "pickup_arrived" }
        ).catch(() => {});
      }

      emitOrderUpdate(order.id, { id: order.id, status: "picked_up" });
      const pickupPts = Math.floor(Number(order.total_paise) / 1000);
      if (pickupPts > 0) awardLoyaltyPoints(order.customer_id, pickupPts, "order", order.id, "Pickup collected").catch(() => {});
      checkAndAwardFirstOrderReferral(order.customer_id).catch(() => {});
      sendInvoiceEmail(order.id).catch(() => {});
      return { statusCode: 200, body: { status: "picked_up", remainingPaise, orderId: order.id } };
    });

    res.status(result.statusCode).json(result.body);
  } catch (error) {
    next(error);
  }
});

// ─── Dine-In endpoints ───────────────────────────────────────────────────────

orderRoutes.post("/:id/table-confirm", requireRole("restaurant", "admin"), async (req, res, next) => {
  try {
    const result = await transaction(async client => {
      const current = await client.query<{
        id: string; customer_id: string; restaurant_id: string; order_type: string; status: string; total_paise: number; party_size: number;
      }>(
        "select id, customer_id, restaurant_id, order_type, status, total_paise, party_size from orders where id = $1 for update",
        [req.params.id]
      );
      const order = current.rows[0];
      if (!order) return { statusCode: 404, body: { error: "Order not found" } };
      if (order.order_type !== "dine_in") return { statusCode: 400, body: { error: "Not a dine-in order" } };
      if (order.status !== "table_requested") return { statusCode: 409, body: { error: "Order is not awaiting table confirmation" } };

      const restaurant = await client.query<{ owner_id: string }>(
        "select owner_id from restaurants where id = $1",
        [order.restaurant_id]
      );
      if (req.user!.role === "restaurant" && restaurant.rows[0]?.owner_id !== req.user!.id) {
        return { statusCode: 403, body: { error: "Forbidden" } };
      }

      await client.query(
        `update orders set status = 'table_confirmed', table_confirmed_at = now(), updated_at = now() where id = $1`,
        [order.id]
      );
      await client.query(
        `insert into order_status_history (order_id, status, changed_by, note) values ($1, 'table_confirmed', $2, 'Restaurant confirmed table')`,
        [order.id, req.user!.id]
      );

      const depositPaise = Math.round(Number(order.total_paise) / 2);
      const hasFood = (await client.query<{ count: string }>(
        "select count(*) from order_items where order_id = $1", [order.id]
      )).rows[0].count !== "0";
      sendPushToUser(
        order.customer_id,
        "Table Confirmed! 🍽️",
        hasFood
          ? `Table secured! Pay ₹${Math.round(depositPaise / 100)} deposit to complete booking.`
          : "Your table is ready! Browse the menu and select your food to complete the booking.",
        { orderId: order.id, type: "dine_in_table_confirmed" }
      ).catch(() => {});

      return { statusCode: 200, body: { status: "table_confirmed", depositPaise, orderId: order.id } };
    });
    res.status(result.statusCode).json(result.body);
  } catch (error) { next(error); }
});

orderRoutes.post("/:id/table-decline", requireRole("restaurant", "admin"), async (req, res, next) => {
  try {
    const result = await transaction(async client => {
      const current = await client.query<{
        id: string; customer_id: string; restaurant_id: string; order_type: string; status: string;
      }>(
        "select id, customer_id, restaurant_id, order_type, status from orders where id = $1 for update",
        [req.params.id]
      );
      const order = current.rows[0];
      if (!order) return { statusCode: 404, body: { error: "Order not found" } };
      if (order.order_type !== "dine_in") return { statusCode: 400, body: { error: "Not a dine-in order" } };
      if (order.status !== "table_requested") return { statusCode: 409, body: { error: "Order is not awaiting table confirmation" } };

      const restaurant = await client.query<{ owner_id: string }>(
        "select owner_id from restaurants where id = $1",
        [order.restaurant_id]
      );
      if (req.user!.role === "restaurant" && restaurant.rows[0]?.owner_id !== req.user!.id) {
        return { statusCode: 403, body: { error: "Forbidden" } };
      }

      await client.query(
        `update orders set status = 'cancelled', cancellation_reason = 'Restaurant declined table request',
           cancelled_at = now(), updated_at = now() where id = $1`,
        [order.id]
      );
      await client.query(
        `insert into order_status_history (order_id, status, changed_by, note) values ($1, 'cancelled', $2, 'Restaurant declined dine-in request')`,
        [order.id, req.user!.id]
      );

      sendPushToUser(
        order.customer_id,
        "Table Unavailable",
        "Sorry, the restaurant couldn't accommodate your table request. No charge has been made.",
        { orderId: order.id, type: "dine_in_table_declined" }
      ).catch(() => {});

      emitOrderUpdate(order.id, { id: order.id, status: "cancelled" });
      return { statusCode: 200, body: { status: "cancelled", orderId: order.id } };
    });
    res.status(result.statusCode).json(result.body);
  } catch (error) { next(error); }
});

orderRoutes.post("/:id/pay-deposit", requireRole("customer"), async (req, res, next) => {
  try {
    const result = await transaction(async client => {
      const current = await client.query<{
        id: string; customer_id: string; restaurant_id: string; order_type: string; status: string; total_paise: number; scheduled_at: string | null;
      }>(
        "select id, customer_id, restaurant_id, order_type, status, total_paise, scheduled_at from orders where id = $1 for update",
        [req.params.id]
      );
      const order = current.rows[0];
      if (!order) return { statusCode: 404, body: { error: "Order not found" } };
      if (order.customer_id !== req.user!.id) return { statusCode: 403, body: { error: "Forbidden" } };
      if (order.order_type !== "dine_in") return { statusCode: 400, body: { error: "Not a dine-in order" } };
      if (order.status !== "table_confirmed") return { statusCode: 409, body: { error: "Table must be confirmed before paying deposit" } };

      const depositPaise = Math.round(Number(order.total_paise) / 2);
      const remainingPaise = Number(order.total_paise) - depositPaise;

      // If customer booked a time slot, no-show window = slot + 30 min (tighter)
      // If ASAP booking, keep the 3-hour window from now
      const noShowExpiresAt = order.scheduled_at
        ? `$2::timestamptz + interval '30 minutes'`
        : `now() + interval '3 hours'`;

      await client.query(
        `update orders set status = 'deposit_paid', deposit_paid_at = now(),
           no_show_expires_at = ${noShowExpiresAt}, updated_at = now() where id = $1`,
        order.scheduled_at ? [order.id, order.scheduled_at] : [order.id]
      );
      await client.query(
        `insert into order_status_history (order_id, status, changed_by, note) values ($1, 'deposit_paid', $2, 'Customer paid 50% deposit')`,
        [order.id, req.user!.id]
      );

      const restaurant = await client.query<{ owner_id: string }>(
        "select owner_id from restaurants where id = $1",
        [order.restaurant_id]
      );
      if (restaurant.rows[0]?.owner_id) {
        sendPushToUser(
          restaurant.rows[0].owner_id,
          "Deposit Received!",
          `Customer paid ₹${Math.round(depositPaise / 100)} deposit. Table is held.`,
          { orderId: order.id, type: "dine_in_deposit_paid" }
        ).catch(() => {});
      }

      return { statusCode: 200, body: { status: "deposit_paid", depositPaise, remainingPaise, orderId: order.id } };
    });
    res.status(result.statusCode).json(result.body);
  } catch (error) { next(error); }
});

orderRoutes.post("/:id/dine-in-arrived", requireRole("customer"), async (req, res, next) => {
  try {
    const result = await transaction(async client => {
      const current = await client.query<{
        id: string; customer_id: string; restaurant_id: string; order_type: string; status: string;
      }>(
        "select id, customer_id, restaurant_id, order_type, status from orders where id = $1 for update",
        [req.params.id]
      );
      const order = current.rows[0];
      if (!order) return { statusCode: 404, body: { error: "Order not found" } };
      if (order.customer_id !== req.user!.id) return { statusCode: 403, body: { error: "Forbidden" } };
      if (order.order_type !== "dine_in") return { statusCode: 400, body: { error: "Not a dine-in order" } };
      if (order.status !== "deposit_paid") return { statusCode: 409, body: { error: "Pay your deposit before arriving" } };

      await client.query(
        `update orders set status = 'dine_in_arrived', dine_in_arrived_at = now(), updated_at = now() where id = $1`,
        [order.id]
      );
      await client.query(
        `insert into order_status_history (order_id, status, changed_by, note) values ($1, 'dine_in_arrived', $2, 'Customer arrived at restaurant')`,
        [order.id, req.user!.id]
      );

      const restaurant = await client.query<{ owner_id: string }>(
        "select owner_id from restaurants where id = $1",
        [order.restaurant_id]
      );
      if (restaurant.rows[0]?.owner_id) {
        sendPushToUser(
          restaurant.rows[0].owner_id,
          "Guest Has Arrived!",
          "Your dine-in guest is at the restaurant. Please seat them and start preparation.",
          { orderId: order.id, type: "dine_in_arrived" }
        ).catch(() => {});
      }

      emitOrderUpdate(order.id, { id: order.id, status: "dine_in_arrived" });
      return { statusCode: 200, body: { status: "dine_in_arrived", orderId: order.id } };
    });
    res.status(result.statusCode).json(result.body);
  } catch (error) { next(error); }
});

// Customer selects food after table is confirmed (before paying deposit)
orderRoutes.post("/:id/select-food", requireRole("customer"), async (req, res, next) => {
  try {
    const body = z.object({
      items: z.array(orderItemInput).min(1),
    }).parse(req.body);

    const result = await transaction(async client => {
      const current = await client.query<{
        id: string; customer_id: string; restaurant_id: string; order_type: string; status: string;
      }>(
        "select id, customer_id, restaurant_id, order_type, status from orders where id = $1 for update",
        [req.params.id]
      );
      const order = current.rows[0];
      if (!order) return { statusCode: 404, body: { error: "Order not found" } };
      if (order.customer_id !== req.user!.id) return { statusCode: 403, body: { error: "Forbidden" } };
      if (order.order_type !== "dine_in") return { statusCode: 400, body: { error: "Not a dine-in order" } };
      if (!["table_confirmed"].includes(order.status)) {
        return { statusCode: 409, body: { error: "Food can only be selected after table is confirmed and before deposit is paid" } };
      }

      const pricing = await priceOrder(client, body.items, undefined, "dine_in", { charges: await resolveCharges(order.restaurant_id) });
      if ("error" in pricing) return { statusCode: 400, body: { error: pricing.error } };

      await client.query("delete from order_items where order_id = $1", [order.id]);
      await insertOrderItems(client, order.id, body.items);

      await client.query(
        `update orders set
           total_paise = $1, subtotal_paise = $2, tax_paise = $3,
           gst_food_paise = $4, gst_services_paise = $5,
           platform_fee_paise = $6, delivery_fee_paise = $7, updated_at = now()
         where id = $8`,
        [pricing.totalPaise, pricing.subtotalPaise, pricing.taxPaise,
         pricing.gstFoodPaise, pricing.gstServicesPaise,
         pricing.platformFeePaise, pricing.deliveryFeePaise, order.id]
      );

      const depositPaise = Math.round(pricing.totalPaise / 2);
      sendPushToUser(
        order.customer_id,
        "Food Selection Confirmed!",
        `Your order total is ₹${Math.round(pricing.totalPaise / 100)}. Pay ₹${Math.round(depositPaise / 100)} deposit to secure the table.`,
        { orderId: order.id, type: "dine_in_food_selected" }
      ).catch(() => {});

      return { statusCode: 200, body: { status: "table_confirmed", ...pricing, depositPaise, orderId: order.id } };
    });

    res.status(result.statusCode).json(result.body);
  } catch (error) { next(error); }
});

orderRoutes.post("/:id/send-bill", requireRole("restaurant", "admin"), async (req, res, next) => {
  try {
    const body = z.object({
      extraAmountPaise: z.number().int().nonnegative().default(0),
      extraNote: z.string().max(200).optional(),
    }).parse(req.body);

    const result = await transaction(async client => {
      const current = await client.query<{
        id: string; customer_id: string; restaurant_id: string; order_type: string; status: string; total_paise: number;
      }>(
        "select id, customer_id, restaurant_id, order_type, status, total_paise from orders where id = $1 for update",
        [req.params.id]
      );
      const order = current.rows[0];
      if (!order) return { statusCode: 404, body: { error: "Order not found" } };
      if (order.order_type !== "dine_in") return { statusCode: 400, body: { error: "Not a dine-in order" } };
      if (order.status !== "dine_in_arrived") return { statusCode: 409, body: { error: "Customer must arrive before sending bill" } };

      const restaurant = await client.query<{ owner_id: string }>(
        "select owner_id from restaurants where id = $1",
        [order.restaurant_id]
      );
      if (req.user!.role === "restaurant" && restaurant.rows[0]?.owner_id !== req.user!.id) {
        return { statusCode: 403, body: { error: "Forbidden" } };
      }

      const depositPaise = Math.round(Number(order.total_paise) / 2);
      const finalBillPaise = Number(order.total_paise) + body.extraAmountPaise;
      const remainingPaise = finalBillPaise - depositPaise;

      await client.query(
        `update orders set status = 'bill_sent', bill_sent_at = now(),
           bill_extra_paise = $1, bill_extra_note = $2, updated_at = now() where id = $3`,
        [body.extraAmountPaise, body.extraNote ?? null, order.id]
      );
      await client.query(
        `insert into order_status_history (order_id, status, changed_by, note) values ($1, 'bill_sent', $2, 'Restaurant sent final bill')`,
        [order.id, req.user!.id]
      );

      sendPushToUser(
        order.customer_id,
        "Your Bill Is Ready!",
        `Total: ₹${Math.round(finalBillPaise / 100)}. Deposit paid: ₹${Math.round(depositPaise / 100)}. Remaining: ₹${Math.round(remainingPaise / 100)}.`,
        { orderId: order.id, type: "dine_in_bill_sent" }
      ).catch(() => {});

      return { statusCode: 200, body: { status: "bill_sent", finalBillPaise, depositPaise, remainingPaise, orderId: order.id } };
    });
    res.status(result.statusCode).json(result.body);
  } catch (error) { next(error); }
});

orderRoutes.post("/:id/pay-bill", requireRole("customer"), async (req, res, next) => {
  try {
    const result = await transaction(async client => {
      const current = await client.query<{
        id: string; customer_id: string; restaurant_id: string; order_type: string;
        status: string; total_paise: number; bill_extra_paise: number;
      }>(
        "select id, customer_id, restaurant_id, order_type, status, total_paise, bill_extra_paise from orders where id = $1 for update",
        [req.params.id]
      );
      const order = current.rows[0];
      if (!order) return { statusCode: 404, body: { error: "Order not found" } };
      if (order.customer_id !== req.user!.id) return { statusCode: 403, body: { error: "Forbidden" } };
      if (order.order_type !== "dine_in") return { statusCode: 400, body: { error: "Not a dine-in order" } };
      if (order.status !== "bill_sent") return { statusCode: 409, body: { error: "Bill has not been sent yet" } };

      const depositPaise = Math.round(Number(order.total_paise) / 2);
      const finalBillPaise = Number(order.total_paise) + Number(order.bill_extra_paise);
      const remainingPaise = finalBillPaise - depositPaise;

      await client.query(
        `update orders set status = 'completed', updated_at = now() where id = $1`,
        [order.id]
      );
      await client.query(
        `insert into order_status_history (order_id, status, changed_by, note) values ($1, 'completed', $2, 'Customer paid final bill')`,
        [order.id, req.user!.id]
      );

      const restaurant = await client.query<{ owner_id: string }>(
        "select owner_id from restaurants where id = $1",
        [order.restaurant_id]
      );
      if (restaurant.rows[0]?.owner_id) {
        sendPushToUser(
          restaurant.rows[0].owner_id,
          "Bill Settled!",
          `Customer paid ₹${Math.round(remainingPaise / 100)}. Order complete.`,
          { orderId: order.id, type: "dine_in_completed" }
        ).catch(() => {});
      }

      emitOrderUpdate(order.id, { id: order.id, status: "completed" });
      const dineInPts = Math.floor(Number(order.total_paise) / 1000);
      if (dineInPts > 0) awardLoyaltyPoints(order.customer_id, dineInPts, "order", order.id, "Dine-in completed").catch(() => {});
      checkAndAwardFirstOrderReferral(order.customer_id).catch(() => {});
      return { statusCode: 200, body: { status: "completed", remainingPaise, orderId: order.id } };
    });
    res.status(result.statusCode).json(result.body);
  } catch (error) { next(error); }
});

// ─────────────────────────────────────────────────────────────────────────────

async function recordDriverEarning(driverId: string, orderId: string, totalPaise: number) {
  const amountPaise = Math.max(3000, Math.round(totalPaise * 0.12));
  await query(
    `insert into wallet_accounts (user_id, balance_paise, total_earnings_paise)
     values ($1, 0, 0)
     on conflict (user_id) do update set updated_at = now()`,
    [driverId]
  );
  await query(
    `with earning as (
       insert into driver_earnings (driver_id, order_id, amount_paise)
       values ($1, $2, $3)
       on conflict (order_id) do nothing
       returning driver_id, order_id, amount_paise
     ),
     wallet_update as (
       update wallet_accounts wa
       set balance_paise = balance_paise + earning.amount_paise,
           total_earnings_paise = total_earnings_paise + earning.amount_paise,
           updated_at = now()
       from earning
       where wa.user_id = earning.driver_id
       returning earning.driver_id, earning.order_id, earning.amount_paise
     )
     insert into wallet_transactions (user_id, type, amount_paise, reference_type, reference_id, status)
     select driver_id, 'earning', amount_paise, 'order', order_id, 'posted'
     from wallet_update`,
    [driverId, orderId, amountPaise]
  );
}

async function canCancelOrder(order: { customer_id: string; restaurant_id: string; status: string; created_at: string }, userId: string, role: string) {
  if (["cancelled", "picked_up", "out_for_delivery", "delivered"].includes(order.status)) {
    return { ok: false, reason: "Order cannot be cancelled after pickup, delivery, or prior cancellation" };
  }

  if (role === "customer") {
    const ageMs = Date.now() - new Date(order.created_at).getTime();
    const withinGracePeriod = ageMs <= 10 * 60 * 1000;
    const editableStatus = order.status === "created" || (order.status === "accepted" && withinGracePeriod) || order.status === "on_the_way";
    if (order.customer_id !== userId || !editableStatus) {
      return { ok: false, reason: "Customer cancellation is allowed only before confirmation or within the accepted-order grace period" };
    }
  }

  if (role === "restaurant") {
    const owner = await query<{ id: string }>("select id from restaurants where id = $1 and owner_id = $2", [order.restaurant_id, userId]);
    if (!owner.rows[0]) {
      return { ok: false, reason: "Restaurant can cancel only its own orders before pickup" };
    }
  }

  return { ok: true };
}

async function recordStatusHistory(orderId: string, status: string, userId: string | null, note: string) {
  await query(
    `insert into order_status_history (order_id, status, changed_by, note)
     values ($1, $2::order_status, $3, $4)`,
    [orderId, status, userId, note]
  );
}

// Award 100 pts to referrer when referred user completes their first order
async function checkAndAwardFirstOrderReferral(customerId: string) {
  const { query: q } = await import("../db");
  const user = await q<{ referred_by: string | null }>(
    "select referred_by from users where id = $1", [customerId]
  );
  const referrerId = user.rows[0]?.referred_by;
  if (!referrerId) return;
  const firstOrder = await q<{ count: string }>(
    `select count(*) from loyalty_points where user_id = $1 and reason = 'order'`, [customerId]
  );
  // Only on their very first completed order
  if (Number(firstOrder.rows[0]?.count ?? 0) !== 1) return;
  await awardLoyaltyPoints(referrerId, 100, "referral_given", customerId, "Friend completed first order 🎉");
  await awardLoyaltyPoints(customerId, 50, "referral_received", referrerId, "Welcome bonus from referral 🎉");
}

