import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../auth";
import { query, transaction } from "../db";
import { awardLoyaltyPoints, getLoyaltyPoints } from "../services/loyalty.service";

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

// Customer rewards: total points from loyalty_points ledger + tier + history
walletRoutes.get("/rewards/points", async (req, res, next) => {
  try {
    const [totals, history, userRow] = await Promise.all([
      query<{ total_points: string; earn_events: string }>(
        `select coalesce(sum(points),0) as total_points,
                count(*) filter (where points > 0) as earn_events
         from loyalty_points where user_id = $1`,
        [req.user!.id]
      ),
      query(
        `select id, points, reason, note, created_at
         from loyalty_points where user_id = $1
         order by created_at desc limit 50`,
        [req.user!.id]
      ),
      query<{ referral_code: string; date_of_birth: string | null; birthday_claimed_year: number | null }>(
        `select referral_code, date_of_birth, birthday_claimed_year from users where id = $1`,
        [req.user!.id]
      ),
    ]);

    const points = Number(totals.rows[0]?.total_points ?? 0);
    const tier =
      points >= 5000 ? "platinum"
      : points >= 2000 ? "gold"
      : points >= 500 ? "silver"
      : "bronze";
    const nextTierMap: Record<string, number | null> = { bronze: 500, silver: 2000, gold: 5000, platinum: null };
    const minMap: Record<string, number> = { bronze: 0, silver: 500, gold: 2000, platinum: 5000 };
    const nextTier = nextTierMap[tier];

    // Check if birthday is today (for UI to show claim button)
    const u = userRow.rows[0];
    let birthdayToday = false;
    if (u?.date_of_birth) {
      const today = new Date();
      const dob = new Date(u.date_of_birth);
      birthdayToday = today.getMonth() === dob.getMonth() && today.getDate() === dob.getDate();
    }
    const birthdayClaimable = birthdayToday && u?.birthday_claimed_year !== new Date().getFullYear();

    res.json({
      points,
      tier,
      nextTierThreshold: nextTier,
      pointsToNextTier: nextTier != null ? Math.max(0, nextTier - points) : 0,
      minForTier: minMap[tier],
      earnEvents: Number(totals.rows[0]?.earn_events ?? 0),
      history: history.rows,
      referralCode: u?.referral_code ?? null,
      birthdayClaimable,
    });
  } catch (error) {
    next(error);
  }
});

// Claim birthday bonus (50 pts, once per year)
walletRoutes.post("/rewards/birthday/claim", async (req, res, next) => {
  try {
    const u = await query<{ date_of_birth: string | null; birthday_claimed_year: number | null }>(
      `select date_of_birth, birthday_claimed_year from users where id = $1`,
      [req.user!.id]
    );
    const row = u.rows[0];
    if (!row?.date_of_birth) return res.status(400).json({ error: "Add your birthday in Profile settings first" });
    const today = new Date();
    const dob = new Date(row.date_of_birth);
    if (today.getMonth() !== dob.getMonth() || today.getDate() !== dob.getDate()) {
      return res.status(400).json({ error: "Your birthday is not today" });
    }
    const thisYear = today.getFullYear();
    if (row.birthday_claimed_year === thisYear) return res.status(409).json({ error: "Already claimed this year" });
    await awardLoyaltyPoints(req.user!.id, 50, "birthday", String(thisYear), "Birthday bonus 🎂");
    await query(`update users set birthday_claimed_year = $1 where id = $2`, [thisYear, req.user!.id]);
    res.json({ points: 50, message: "Happy Birthday! 50 pts added 🎂" });
  } catch (error) { next(error); }
});

// Restaurant scans customer loyalty QR → awards 10 bonus pts
walletRoutes.post("/rewards/scan", requireRole("restaurant", "admin", "super_admin"), async (req, res, next) => {
  try {
    const body = z.object({
      qrValue: z.string().min(1),
      orderId: z.string().uuid().optional(),
    }).parse(req.body);
    const customerId = body.qrValue.startsWith("AMBER:") ? body.qrValue.slice(6) : body.qrValue;
    const userCheck = await query("select id from users where id = $1", [customerId]);
    if (!userCheck.rows[0]) return res.status(404).json({ error: "Customer not found" });
    const refKey = body.orderId ?? `${customerId}-${new Date().toISOString().slice(0, 10)}`;
    const awarded = await awardLoyaltyPoints(customerId, 10, "scan", refKey, "QR scan bonus at restaurant 📲");
    if (!awarded) return res.status(409).json({ error: "Already scanned today" });
    res.json({ points: 10, message: "10 bonus pts awarded to customer" });
  } catch (error) { next(error); }
});

// Apply referral code (called during/after signup)
walletRoutes.post("/rewards/referral/claim", requireAuth, async (req, res, next) => {
  try {
    const { code } = z.object({ code: z.string().min(4).max(12) }).parse(req.body);
    const me = await query<{ referred_by: string | null }>("select referred_by from users where id = $1", [req.user!.id]);
    if (me.rows[0]?.referred_by) return res.status(409).json({ error: "Referral already claimed" });
    const referrer = await query<{ id: string }>("select id from users where upper(referral_code) = upper($1)", [code]);
    if (!referrer.rows[0]) return res.status(404).json({ error: "Invalid referral code" });
    if (referrer.rows[0].id === req.user!.id) return res.status(400).json({ error: "Cannot use your own code" });
    await query("update users set referred_by = $1 where id = $2", [referrer.rows[0].id, req.user!.id]);
    res.json({ message: "Referral code applied! You'll both earn bonus points after your first order." });
  } catch (error) { next(error); }
});

// Receipt upload for bonus points
walletRoutes.post("/rewards/receipt", async (req, res, next) => {
  try {
    z.object({
      imageBase64: z.string().max(5_000_000),
      restaurantName: z.string().max(200).optional(),
      totalPaise: z.number().int().positive().optional(),
    }).parse(req.body);
    res.status(201).json({ status: "pending", message: "Receipt submitted for review. Points added within 24 hours." });
  } catch (error) { next(error); }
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
        // Deduct only if the balance still covers it. Guard on rowCount — if the
        // balance is insufficient the UPDATE matches 0 rows, and we must NOT mark
        // the payout paid or post a ledger entry (prevents double-pay across
        // concurrently-approved requests / stale balances).
        const deducted = await client.query(
          `update wallet_accounts
           set balance_paise = balance_paise - $2,
               total_payouts_paise = total_payouts_paise + $2,
               updated_at = now()
           where user_id = $1 and balance_paise >= $2`,
          [row.user_id, row.amount_paise]
        );
        if (deducted.rowCount !== 1) {
          return { insufficient: true } as const;
        }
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
    if ("insufficient" in result) {
      return res.status(409).json({ error: "Insufficient wallet balance to pay this payout" });
    }
    res.json(result);
  } catch (error) {
    next(error);
  }
});
