import { Router } from "express";
import { z } from "zod";
import { query } from "../db";
import { signToken, signRefreshToken, verifyRefreshToken, UserRole, requireAuth } from "../auth";
import { createOtp, verifyOtp, createEmailOtp, verifyEmailOtp } from "../services/otp.service";
import { isEmail } from "../services/email.service";
import { verifyGoogleIdToken } from "../services/google-auth.service";

export const authRoutes = Router();

// OTP request — destination is a phone OR an email.
authRoutes.post("/otp/request", async (req, res, next) => {
  try {
    const body = z.object({
      phone: z.string().min(8).optional(),
      email: z.string().email().optional(),
    }).refine(b => b.phone || b.email, { message: "phone or email is required" }).parse(req.body);

    if (body.email && isEmail(body.email)) {
      res.json(await createEmailOtp(body.email.trim().toLowerCase()));
    } else {
      res.json(await createOtp(body.phone!));
    }
  } catch (error) {
    next(error);
  }
});

// Guest session — no verification. Always creates a NEW guest customer record
// (never attaches to an existing real account, so it can't be used to bypass
// OTP). Optional name/phone are stored as contact info for the restaurant/driver.
authRoutes.post("/guest", async (req, res, next) => {
  try {
    const body = z.object({
      name:  z.string().max(80).optional(),
      phone: z.string().min(8).max(15).optional(),
    }).parse(req.body);
    const created = await query<{ id: string; role: UserRole; name: string | null; phone: string | null }>(
      `insert into users (name, phone, role, is_guest)
       values ($1, $2, 'customer', true)
       returning id, role, name, phone`,
      [body.name?.trim() || "Guest", body.phone?.trim() || null]
    );
    const user = created.rows[0];
    const authUser = { id: user.id, role: user.role };
    res.json({
      token: signToken(authUser),
      refreshToken: signRefreshToken(authUser),
      user: { ...user, is_guest: true },
      guest: true,
    });
  } catch (error) {
    next(error);
  }
});

authRoutes.post("/otp/verify", async (req, res, next) => {
  try {
    const body = z.object({
      phone: z.string().min(8).optional(),
      email: z.string().email().optional(),
      code: z.string().length(6),
      role: z.enum(["customer", "driver", "restaurant", "admin", "super_admin", "delivery_admin"]).default("customer")
    }).refine(b => b.phone || b.email, { message: "phone or email is required" }).parse(req.body);

    const email = body.email ? body.email.trim().toLowerCase() : undefined;
    const valid = email ? await verifyEmailOtp(email, body.code) : await verifyOtp(body.phone!, body.code);
    if (!valid) {
      return res.status(401).json({ error: "Invalid OTP" });
    }

    const user = await upsertUser(email ? { email, role: body.role } : { phone: body.phone!, role: body.role });
    if (user.is_banned) {
      return res.status(403).json({ error: "This account has been suspended. Contact support." });
    }
    const authUser = { id: user.id, role: user.role };
    res.json({ token: signToken(authUser), refreshToken: signRefreshToken(authUser), user });
  } catch (error) {
    next(error);
  }
});

authRoutes.post("/google", async (req, res, next) => {
  try {
    const body = z.object({
      idToken: z.string().min(20),
      role: z.enum(["customer", "driver"]).default("customer")
    }).parse(req.body);
    const profile = await verifyGoogleIdToken(body.idToken);
    const user = await upsertUser({ email: profile.email, name: profile.name, googleId: profile.googleId, role: body.role });
    if (user.is_banned) {
      return res.status(403).json({ error: "This account has been suspended. Contact support." });
    }
    const authUser = { id: user.id, role: user.role };
    res.json({ token: signToken(authUser), refreshToken: signRefreshToken(authUser), user });
  } catch (error) {
    next(error);
  }
});

authRoutes.post("/refresh", async (req, res, next) => {
  try {
    const { refreshToken } = z.object({ refreshToken: z.string().min(10) }).parse(req.body);
    const decoded = verifyRefreshToken(refreshToken);
    const result = await query<{ id: string; role: UserRole; is_banned: boolean; deleted_at: string | null }>(
      "select id, role, is_banned, deleted_at from users where id = $1",
      [decoded.id]
    );
    if (!result.rows[0]) return res.status(401).json({ error: "User not found" });
    if (result.rows[0].deleted_at) return res.status(401).json({ error: "This account has been deleted." });
    if (result.rows[0].is_banned) return res.status(403).json({ error: "This account has been suspended. Contact support." });
    const authUser = { id: result.rows[0].id, role: result.rows[0].role };
    res.json({ token: signToken(authUser), refreshToken: signRefreshToken(authUser) });
  } catch {
    res.status(401).json({ error: "Invalid or expired refresh token" });
  }
});

authRoutes.get("/profile", requireAuth, async (req: any, res, next) => {
  try {
    const result = await query(
      `select id, phone, email, name, first_name, last_name, default_address, alternate_address,
              dietary_pref, veg_only_restaurants, veg_days,
              date_of_birth, referral_code, avatar_url
       from users where id = $1`,
      [req.user.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "User not found" });
    res.json(result.rows[0]);
  } catch (error) { next(error); }
});

authRoutes.patch("/profile", requireAuth, async (req: any, res, next) => {
  try {
    const body = z.object({
      first_name:  z.string().max(50).optional(),
      last_name:   z.string().max(50).optional(),
      email:       z.string().email().max(200).optional(),
      default_address:   z.string().max(300).optional(),
      alternate_address: z.string().max(300).optional(),
      dietary_pref: z.enum(["all", "veg", "non_veg"]).optional(),
      veg_only_restaurants: z.boolean().optional(),
      veg_days: z.array(z.number().int().min(0).max(6)).max(7).optional().nullable(),
      date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      avatar_url:  z.string().url().max(2000).optional().nullable(),
    }).parse(req.body);
    const result = await query(
      `update users set
         first_name        = coalesce($2, first_name),
         last_name         = coalesce($3, last_name),
         default_address   = coalesce($4, default_address),
         date_of_birth     = coalesce($5::date, date_of_birth),
         avatar_url        = case when $6::text is not null then $6 else avatar_url end,
         email             = coalesce($7, email),
         alternate_address = coalesce($8, alternate_address),
         dietary_pref      = coalesce($9, dietary_pref),
         veg_only_restaurants = coalesce($10, veg_only_restaurants),
         veg_days          = case when $11::boolean then $12::int[] else veg_days end,
         updated_at        = now()
       where id = $1
       returning id, phone, email, name, first_name, last_name, default_address, alternate_address,
                 dietary_pref, veg_only_restaurants, veg_days, date_of_birth, referral_code, avatar_url`,
      [req.user.id, body.first_name ?? null, body.last_name ?? null, body.default_address ?? null,
       body.date_of_birth ?? null, body.avatar_url ?? null, body.email?.trim().toLowerCase() ?? null,
       body.alternate_address ?? null, body.dietary_pref ?? null,
       body.veg_only_restaurants ?? null,
       body.veg_days !== undefined, body.veg_days ?? null]
    );
    res.json(result.rows[0]);
  } catch (error) { next(error); }
});

// Account deletion (privacy policy / Play Store requirement). Anonymize-in-place:
// null/redact every PII column and stamp deleted_at, but keep the users row so
// order & financial records retain FK integrity (GST retention). Wipes device
// push tokens and favorites, and forfeits any wallet balance. Login can never
// resurrect the account — phone/email/google_id are gone (OTP + Google lookups
// match nothing) and /refresh rejects deleted accounts. Customers only:
// restaurant/driver/admin accounts have operational obligations → support flow.
authRoutes.delete("/account", requireAuth, async (req: any, res, next) => {
  try {
    if (req.user.role !== "customer") {
      return res.status(400).json({ error: "This account type cannot be deleted in-app. Please contact support." });
    }
    const result = await query<{ id: string }>(
      `update users set
         phone = null, email = null, google_id = null,
         name = 'Deleted User', first_name = null, last_name = null,
         default_address = null, alternate_address = null,
         avatar_url = null, upi_id = null, date_of_birth = null,
         deleted_at = now(), updated_at = now()
       where id = $1 and deleted_at is null
       returning id`,
      [req.user.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Account not found or already deleted" });
    await query("delete from device_tokens where user_id = $1", [req.user.id]);
    await query("delete from restaurant_favorites where user_id = $1", [req.user.id]);
    await query("update wallet_accounts set balance_paise = 0, updated_at = now() where user_id = $1", [req.user.id]);
    console.log(JSON.stringify({ level: "info", service: "og-backend", message: "account_deleted", userId: req.user.id }));
    res.json({ deleted: true });
  } catch (error) { next(error); }
});

async function upsertUser(input: {
  phone?: string;
  email?: string;
  name?: string;
  googleId?: string;
  role: UserRole;
}) {
  const existing = await query<{ id: string }>(
    `select id from users
     where ($1::text is not null and phone = $1)
        or ($2::text is not null and email = $2)
        or ($3::text is not null and google_id = $3)
     order by created_at desc
     limit 1`,
    [input.phone ?? null, input.email ?? null, input.googleId ?? null]
  );

  if (existing.rows[0]) {
    // For existing users, preserve their role from the database
    // (don't allow role changes on re-login; admins manage role changes separately)
    const result = await query<{ id: string; phone: string | null; email: string | null; name: string | null; first_name: string | null; role: UserRole; is_banned: boolean }>(
      `update users
       set phone = coalesce($2, phone),
           email = coalesce($3, email),
           name = coalesce($4, name),
           google_id = coalesce($5, google_id),
           updated_at = now()
       where id = $1
       returning id, phone, email, name, first_name, role, is_banned`,
      [existing.rows[0].id, input.phone ?? null, input.email ?? null, input.name ?? null, input.googleId ?? null]
    );

    return result.rows[0];
  }

  // Self-registerable roles: customer, driver, and restaurant. A new restaurant
  // is created 'pending' and stays invisible until a super-admin approves it, so
  // this is safe. Elevated staff roles (admin / super_admin / delivery_admin)
  // are never self-assigned — they fall back to customer and must be granted.
  const safeRole: UserRole = ["customer", "driver", "restaurant"].includes(input.role) ? input.role : "customer";

  const result = await query<{ id: string; phone: string | null; email: string | null; name: string | null; first_name: string | null; role: typeof input.role; is_banned: boolean }>(
    `insert into users (phone, email, name, google_id, role, referral_code)
     values ($1, $2, $3, $4, $5, upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 8)))
     returning id, phone, email, name, first_name, role, is_banned`,
    [input.phone ?? null, input.email ?? null, input.name ?? null, input.googleId ?? null, safeRole]
  );

  return result.rows[0];
}
