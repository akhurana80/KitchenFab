import { Router } from "express";
import { z } from "zod";
import { query } from "../db";
import { signToken, signRefreshToken, verifyRefreshToken, UserRole, requireAuth } from "../auth";
import { createOtp, verifyOtp } from "../services/otp.service";
import { verifyGoogleIdToken } from "../services/google-auth.service";

export const authRoutes = Router();

authRoutes.post("/otp/request", async (req, res, next) => {
  try {
    const body = z.object({ phone: z.string().min(8) }).parse(req.body);
    res.json(await createOtp(body.phone));
  } catch (error) {
    next(error);
  }
});

authRoutes.post("/otp/verify", async (req, res, next) => {
  try {
    const body = z.object({
      phone: z.string().min(8),
      code: z.string().length(6),
      role: z.enum(["customer", "driver", "restaurant", "admin", "super_admin", "delivery_admin"]).default("customer")
    }).parse(req.body);

    const valid = await verifyOtp(body.phone, body.code);
    if (!valid) {
      return res.status(401).json({ error: "Invalid OTP" });
    }

    const user = await upsertUser({ phone: body.phone, role: body.role });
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
    const result = await query<{ id: string; role: UserRole }>(
      "select id, role from users where id = $1",
      [decoded.id]
    );
    if (!result.rows[0]) return res.status(401).json({ error: "User not found" });
    const authUser = { id: result.rows[0].id, role: result.rows[0].role };
    res.json({ token: signToken(authUser), refreshToken: signRefreshToken(authUser) });
  } catch {
    res.status(401).json({ error: "Invalid or expired refresh token" });
  }
});

authRoutes.get("/profile", requireAuth, async (req: any, res, next) => {
  try {
    const result = await query(
      `select id, phone, email, name, first_name, last_name, default_address,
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
      default_address: z.string().max(300).optional(),
      date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      avatar_url:  z.string().url().max(2000).optional().nullable(),
    }).parse(req.body);
    const result = await query(
      `update users set
         first_name      = coalesce($2, first_name),
         last_name       = coalesce($3, last_name),
         default_address = coalesce($4, default_address),
         date_of_birth   = coalesce($5::date, date_of_birth),
         avatar_url      = case when $6::text is not null then $6 else avatar_url end,
         updated_at      = now()
       where id = $1
       returning id, phone, email, name, first_name, last_name, default_address, date_of_birth, referral_code, avatar_url`,
      [req.user.id, body.first_name ?? null, body.last_name ?? null, body.default_address ?? null,
       body.date_of_birth ?? null, body.avatar_url ?? null]
    );
    res.json(result.rows[0]);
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
    const result = await query<{ id: string; phone: string | null; email: string | null; name: string | null; first_name: string | null; role: UserRole }>(
      `update users
       set phone = coalesce($2, phone),
           email = coalesce($3, email),
           name = coalesce($4, name),
           google_id = coalesce($5, google_id),
           updated_at = now()
       where id = $1
       returning id, phone, email, name, first_name, role`,
      [existing.rows[0].id, input.phone ?? null, input.email ?? null, input.name ?? null, input.googleId ?? null]
    );

    return result.rows[0];
  }

  // New self-registered users can only be customer or driver — staff roles are assigned by admins
  const safeRole: UserRole = ["customer", "driver"].includes(input.role) ? input.role : "customer";

  const result = await query<{ id: string; phone: string | null; email: string | null; name: string | null; first_name: string | null; role: typeof input.role }>(
    `insert into users (phone, email, name, google_id, role, referral_code)
     values ($1, $2, $3, $4, $5, upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 8)))
     returning id, phone, email, name, first_name, role`,
    [input.phone ?? null, input.email ?? null, input.name ?? null, input.googleId ?? null, safeRole]
  );

  return result.rows[0];
}
