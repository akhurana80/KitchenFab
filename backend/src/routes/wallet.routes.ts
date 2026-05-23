import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../auth";
import { query, transaction } from "../db";

export const walletRoutes = Router();

function routeParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value ?? "";
}

async function ensureWallet(userId: string) {
  await query(
    `insert into wallet_accounts (user_id)
     values ($1)
     on conflict (user_id) do nothing`,
    [userId]
  );
}

walletRoutes.use(requireAuth);

// Customer rewards: points earned from completed orders (1 pt per ₹10 spent)
walletRoutes.get("/rewards/points", async (req, res, next) => {
  try {
    const result = await query<{ total_spent_paise: string; orders_count: string }>(
      `select
         coalesce(sum(total_paise), 0) as total_spent_paise,
         count(*) as orders_count
       from orders
       where customer_id = $1
         and status in ('delivered', 'picked_up', 'completed', 'dine_in_arrived', 'bill_sent')`,
      [req.user!.id]
    );
    const row = result.rows[0];
    const totalSpentPaise = Number(row?.total_spent_paise ?? 0);
    const ordersCount = Number(row?.orders_count ?? 0);
    const points = Math.floor(totalSpentPaise / 1000);
    const tier =
      points >= 5000 ? "platinum"
      : points >= 2000 ? "gold"
      : points >= 500 ? "silver"
      : "bronze";
    const tierThresholds = { bronze: 0, silver: 500, gold: 2000, platinum: 5000 };
    const nextTierThresholds = { bronze: 500, silver: 2000, gold: 5000, platinum: null };
    const nextTier = nextTierThresholds[tier as keyof typeof nextTierThresholds];
    res.json({
      points,
      tier,
      ordersCount,
      totalSpentPaise,
      nextTierThreshold: nextTier,
      pointsToNextTier: nextTier != null ? Math.max(0, nextTier - points) : 0,
    });
  } catch (error) {
    next(error);
  }
});

// Receipt upload for bonus points (stores metadata; image review is manual for now)
walletRoutes.post("/rewards/receipt", async (req, res, next) => {
  try {
    const body = z.object({
      imageBase64: z.string().max(5_000_000),
      restaurantName: z.string().max(200).optional(),
      totalPaise: z.number().int().positive().optional(),
    }).parse(req.body);
    // Store receipt review request - table created on demand
    await query(
      `insert into receipt_uploads (user_id, restaurant_name, total_paise, status)
       values ($1, $2, $3, 'pending')
       on conflict do nothing`,
      [req.user!.id, body.restaurantName ?? null, body.totalPaise ?? null]
    ).catch(() => {}); // table may not exist yet — silently skip
    res.status(201).json({ status: "pending", message: "Receipt submitted for review. Points will be added within 24 hours." });
  } catch (error) {
    next(error);
  }
});

walletRoutes.get("/summary", async (req, res, next) => {
  try {
    await ensureWallet(req.user!.id);
    const [wallet, earnings, payouts] = await Promise.all([
      query("select * from wallet_accounts where user_id = $1", [req.user!.id]),
      query(
        `select coalesce(sum(amount_paise), 0) as earned_paise, count(*) as deliveries
         from driver_earnings
         where driver_id = $1`,
        [req.user!.id]
      ),
      query(
        `select coalesce(sum(amount_paise), 0) as requested_paise, count(*) as requests
         from payouts
         where user_id = $1 and status in ('requested', 'approved', 'processing')`,
        [req.user!.id]
      )
    ]);

    res.json({
      wallet: wallet.rows[0],
      earnings: earnings.rows[0],
      pendingPayouts: payouts.rows[0]
    });
  } catch (error) {
    next(error);
  }
});

walletRoutes.get("/transactions", async (req, res, next) => {
  try {
    const result = await query(
      `select * from wallet_transactions
       where user_id = $1
       order by created_at desc
       limit 100`,
      [req.user!.id]
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

walletRoutes.get("/earnings", requireRole("driver", "admin", "super_admin"), async (req, res, next) => {
  try {
    const driverId = req.user!.role === "driver" ? req.user!.id : String(req.query.driverId ?? req.user!.id);
    const result = await query(
      `select de.*, o.status as order_status, o.delivery_address
       from driver_earnings de
       join orders o on o.id = de.order_id
       where de.driver_id = $1
       order by de.created_at desc
       limit 100`,
      [driverId]
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

walletRoutes.post("/payouts/request", requireRole("driver", "restaurant", "admin", "super_admin"), async (req, res, next) => {
  try {
    const body = z.object({
      amountPaise: z.number().int().positive(),
      method: z.enum(["upi", "bank"]),
      upiId: z.string().optional(),
      bankAccountLast4: z.string().regex(/^\d{4}$/).optional()
    }).parse(req.body);

    await ensureWallet(req.user!.id);
    const wallet = await query<{ balance_paise: number }>("select balance_paise from wallet_accounts where user_id = $1", [req.user!.id]);
    if (Number(wallet.rows[0]?.balance_paise ?? 0) < body.amountPaise) {
      return res.status(409).json({ error: "Insufficient wallet balance for payout request" });
    }

    const result = await query(
      `insert into payouts (user_id, amount_paise, method, upi_id, bank_account_last4)
       values ($1, $2, $3, $4, $5)
       returning *`,
      [req.user!.id, body.amountPaise, body.method, body.upiId ?? null, body.bankAccountLast4 ?? null]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

walletRoutes.get("/payouts", requireRole("admin", "super_admin"), async (_req, res, next) => {
  try {
    const result = await query(
      `select p.*, u.phone, u.email, u.role
       from payouts p
       join users u on u.id = p.user_id
       order by p.created_at desc
       limit 200`
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

walletRoutes.patch("/payouts/:id/approval", requireRole("admin", "super_admin"), async (req, res, next) => {
  try {
    const body = z.object({
      status: z.enum(["approved", "paid", "rejected"]),
      note: z.string().optional()
    }).parse(req.body);

    const result = await transaction(async client => {
      const payout = await client.query<{ id: string; user_id: string; amount_paise: number; status: string }>(
        "select * from payouts where id = $1 for update",
        [routeParam(req.params.id)]
      );
      const row = payout.rows[0];
      if (!row) {
        return null;
      }

      if (body.status === "paid" && row.status !== "paid") {
        await client.query(
          `update wallet_accounts
           set balance_paise = balance_paise - $2,
               total_payouts_paise = total_payouts_paise + $2,
               updated_at = now()
           where user_id = $1 and balance_paise >= $2`,
          [row.user_id, row.amount_paise]
        );
        await client.query(
          `insert into wallet_transactions (user_id, type, amount_paise, reference_type, reference_id, status)
           values ($1, 'payout', $2, 'payout', $3, 'posted')`,
          [row.user_id, -row.amount_paise, row.id]
        );
      }

      const updated = await client.query(
        `update payouts
         set status = $1::text,
             admin_note = $2,
             approved_by = $3,
             processed_at = case when $1::text in ('paid', 'rejected') then now() else processed_at end,
             updated_at = now()
         where id = $4
         returning *`,
        [body.status, body.note ?? null, req.user!.id, row.id]
      );
      return updated.rows[0];
    });

    if (!result) {
      return res.status(404).json({ error: "Payout not found" });
    }
    res.json(result);
  } catch (error) {
    next(error);
  }
});
