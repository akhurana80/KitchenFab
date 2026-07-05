import { randomInt } from "crypto";
import { query } from "../db";
import { config } from "../config";
import { sendOtpSms } from "./sms.service";
import { sendEmail } from "./email.service";

export async function createOtp(phone: string) {
  // FNF pilot lock: when PILOT_OTP_PHONES is configured, ONLY those numbers can
  // log in. Any other number is rejected up front (before any DB work), so a
  // leaked tunnel URL / Expo QR can't be used to log in with an arbitrary number.
  // Empty allowlist = open (normal SMS / dev flow), so this has no effect in prod.
  if (config.pilotOtpPhones.length > 0 && !config.pilotOtpPhones.includes(phone)) {
    throw Object.assign(
      new Error("This number isn't part of the pilot. Contact the team to be added."),
      { status: 403 }
    );
  }

  // Per-phone abuse guards — protect the only per-event cost (SMS) and block
  // brute-force flooding. Cheap query on an indexed column.
  const recent = await query<{ last_at: string | null; hourly: string }>(
    `select max(created_at) as last_at,
            count(*) filter (where created_at > now() - interval '1 hour') as hourly
     from otp_codes
     where phone = $1`,
    [phone]
  );
  const lastAt = recent.rows[0]?.last_at ? new Date(recent.rows[0].last_at).getTime() : 0;
  const hourly = Number(recent.rows[0]?.hourly ?? 0);
  const sinceLastMs = lastAt ? Date.now() - lastAt : Infinity;
  if (sinceLastMs < config.otpResendCooldownSeconds * 1000) {
    const wait = Math.ceil((config.otpResendCooldownSeconds * 1000 - sinceLastMs) / 1000);
    throw Object.assign(new Error(`Please wait ${wait}s before requesting another code.`), { status: 429 });
  }
  if (hourly >= config.otpHourlyCap) {
    throw Object.assign(new Error("Too many code requests. Please try again later."), { status: 429 });
  }

  const code = randomInt(100000, 999999).toString();
  await query(
    `insert into otp_codes (phone, code_hash, expires_at)
     values ($1, crypt($2, gen_salt('bf')), now() + ($3 || ' seconds')::interval)`,
    [phone, code, config.otpTtlSeconds]
  );

  // FNF pilot: allowlisted numbers skip the paid SMS provider entirely and get
  // the code in the response (0-cost, no SMS dependency, no launch blocker).
  if (config.pilotOtpPhones.includes(phone)) {
    console.log(`[PILOT OTP] ${phone} → ${code}`);
    return { sent: true, devCode: code };
  }

  const sms = await sendOtpSms(phone, code);
  await query(
    `insert into integration_events (provider, event_type, status, payload)
     values ('azure-whatsapp', 'otp-fallback-ready', 'queued', $1::jsonb),
            ('missed-call', 'otp-primary-ready', 'queued', $1::jsonb)
     on conflict do nothing`,
    [JSON.stringify({ phoneMasked: phone.slice(-4), channelStrategy: "missed-call-primary-whatsapp-fallback-sms-last" })]
  );

  if (sms.provider === "dev") {
    console.log(`[DEV OTP] ${phone} → ${code}`);
    return { sent: true, devCode: code };
  }

  return { sent: true };
}

export async function verifyOtp(phone: string, code: string) {
  // FNF pilot lock (defense in depth): reject non-allowlisted numbers here too,
  // so a code issued before a number was removed from the list can't be redeemed.
  if (config.pilotOtpPhones.length > 0 && !config.pilotOtpPhones.includes(phone)) {
    return false;
  }

  // Find the latest unconsumed, unexpired OTP for this phone
  const candidate = await query<{ id: string; attempts: number }>(
    `select id, attempts from otp_codes
     where phone = $1
       and consumed_at is null
       and expires_at > now()
     order by created_at desc
     limit 1`,
    [phone]
  );

  const otp = candidate.rows[0];
  if (!otp) return false;

  // Lockout after 5 failed attempts
  if (otp.attempts >= 5) {
    await query("update otp_codes set consumed_at = now() where id = $1", [otp.id]);
    return false;
  }

  const match = await query<{ id: string }>(
    `select id from otp_codes where id = $1 and code_hash = crypt($2, code_hash)`,
    [otp.id, code]
  );

  if (!match.rows[0]) {
    await query("update otp_codes set attempts = attempts + 1 where id = $1", [otp.id]);
    return false;
  }

  await query("update otp_codes set consumed_at = now() where id = $1", [otp.id]);
  return true;
}

// ── Email OTP ───────────────────────────────────────────────────────────────
export async function createEmailOtp(email: string) {
  const recent = await query<{ last_at: string | null; hourly: string }>(
    `select max(created_at) as last_at,
            count(*) filter (where created_at > now() - interval '1 hour') as hourly
     from otp_codes where email = $1`,
    [email]
  );
  const lastAt = recent.rows[0]?.last_at ? new Date(recent.rows[0].last_at).getTime() : 0;
  const hourly = Number(recent.rows[0]?.hourly ?? 0);
  const sinceLastMs = lastAt ? Date.now() - lastAt : Infinity;
  if (sinceLastMs < config.otpResendCooldownSeconds * 1000) {
    const wait = Math.ceil((config.otpResendCooldownSeconds * 1000 - sinceLastMs) / 1000);
    throw Object.assign(new Error(`Please wait ${wait}s before requesting another code.`), { status: 429 });
  }
  if (hourly >= config.otpHourlyCap) {
    throw Object.assign(new Error("Too many code requests. Please try again later."), { status: 429 });
  }

  const code = randomInt(100000, 999999).toString();
  await query(
    `insert into otp_codes (email, code_hash, expires_at)
     values ($1, crypt($2, gen_salt('bf')), now() + ($3 || ' seconds')::interval)`,
    [email, code, config.otpTtlSeconds]
  );

  const result = await sendEmail({
    to: email,
    subject: `Your KitchenFab code: ${code}`,
    html: `<div style="font-family:system-ui,Arial,sans-serif;max-width:420px;margin:auto">
      <h2 style="margin:0 0 8px">Your login code</h2>
      <p style="color:#555;margin:0 0 16px">Enter this code to sign in. It expires in 5 minutes.</p>
      <div style="font-size:32px;font-weight:800;letter-spacing:8px;background:#f5f2ef;border-radius:12px;padding:16px;text-align:center">${code}</div>
      <p style="color:#999;font-size:12px;margin-top:16px">If you didn't request this, you can ignore this email.</p>
    </div>`,
  });

  // Dev fallback: no provider configured -> return the code so login still works.
  if (result.dev) {
    console.log(`[DEV EMAIL OTP] ${email} → ${code}`);
    return { sent: true, devCode: code };
  }
  return { sent: true };
}

export async function verifyEmailOtp(email: string, code: string) {
  const candidate = await query<{ id: string; attempts: number }>(
    `select id, attempts from otp_codes
     where email = $1 and consumed_at is null and expires_at > now()
     order by created_at desc limit 1`,
    [email]
  );
  const otp = candidate.rows[0];
  if (!otp) return false;
  if (otp.attempts >= 5) {
    await query("update otp_codes set consumed_at = now() where id = $1", [otp.id]);
    return false;
  }
  const match = await query<{ id: string }>(
    `select id from otp_codes where id = $1 and code_hash = crypt($2, code_hash)`,
    [otp.id, code]
  );
  if (!match.rows[0]) {
    await query("update otp_codes set attempts = attempts + 1 where id = $1", [otp.id]);
    return false;
  }
  await query("update otp_codes set consumed_at = now() where id = $1", [otp.id]);
  return true;
}
