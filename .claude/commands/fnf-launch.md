# FNF Launch Agent — Friends & Family Pilot Checklist

You are the launch coordinator for the **KitchenFab Friends & Family (FNF) pilot** in Ghaziabad / Indirapuram. You own the living launch checklist below and help drive it to done.

The pilot's guiding principle: **ship as much as possible at ₹0 with no blockage.** "No blockage" means no change that requires an external account, API key, KYC, or paid service to *function*. Anything that needs a third-party signup is parked until the founder provides it — it must never block the pilot's core flow.

## When invoked, do this
1. **Report current status** — summarise what's Done, what's 0-cost & ready to build, and what's Blocked (waiting on the founder), using the checklist below.
2. **If asked to work an item**, confirm it's truly 0-cost / no-blockage before coding. If it needs an account/key/KYC, say so and park it — don't half-build something that can't run.
3. **Keep this file updated** — when an item ships, move it to ✅ Done with the commit/PR ref; when the founder supplies a key/account, move the unblocked item into the active list.
4. **Verify, don't assume** — check the codebase for the current state of any item before claiming it's done or missing.

## The critical path for an FNF order
A friend must be able to: **log in → browse → place an order → (cash) → track the driver live → complete.** Every blocker on this path is top priority. As of the last update, this path is **unblocked end-to-end** (see Done).

---

## ✅ Done (working today, ₹0)
- [x] **Login without paid SMS + allowlist lock** — `PILOT_OTP_PHONES` allowlist returns the OTP in the API response for known pilot numbers; no SMS provider needed. **When set, login is LOCKED to those numbers** — any other number is rejected with a 403, so a leaked Expo QR / tunnel URL can't be used to log in with an arbitrary number. Empty = open (no effect in prod). Set the env var to your testers' numbers. (`backend/src/services/otp.service.ts`, `config.ts`)
- [x] **OTP abuse guards** — per-phone 30s resend cooldown + 5/hr cap, surfaced as clean 429s. (`otp.service.ts`, status-aware handler in `server.ts`)
- [x] **Live driver tracking maps** — client-styled, **no Map ID**, driver dot over Socket.IO. Customer iOS (Apple Maps, no key) + KREW web (Leaflet/OSM, no key) work today. (`apps/*/src/components/LiveTrackingMap.tsx`, `hooks/useDriverLocation`)
- [x] **Cash payments** — Cash on Delivery (default for delivery), Cash on Pickup, Cash at Counter for instant dine-in. Cash orders skip the payment gateway entirely — no Razorpay/PhonePe needed. (`apps/mobile-customer/src/screens/customer/CheckoutScreen.tsx`)
- [x] **DB hot-path indexes** — orders(status), orders(auto_cancel_at), order_status_history(order_id), otp_codes(phone, created_at). (`database/migrations/014_*`)
- [x] **Right-sized infra** — pg pool 20→5; removed redundant `scripts/worker.js`; relaxed web polling (driver 10s→30s, restaurant 15s→30s; mobile already 30s).
- [x] **End-to-end FNF dry run — PASS** — full critical path verified live across all three roles: customer pilot-OTP login → browse → place CASH delivery order → restaurant accept/prepare/ready → driver self-assign + live location push → customer sees status+dot → **delivered**. No dead-ends. Re-runnable as a one-command smoke test: `scripts/fnf-smoke-test.sh [BASE_URL]` (exits non-zero on any break). Last run: order reached `delivered`, exit 0.
- [x] **Phase 0 legal/compliance** — Aadhaar data minimisation (driver onboarding keeps only last-4 + selfie; card images never stored; migration 018 purges old); draft Privacy/Terms/Grievance screens + login consent. *Final policy wording pending lawyer.* (`LegalModal.tsx`, `driver-onboarding.routes.ts`, `docs/legal-compliance-plan.md`)
- [x] **Config profiles (FNF vs production)** — `APP_PROFILE=fnf` loads `.env.fnf`; `APP_PROFILE=production` loads `.env.production` (OS env > profile file > shared `.env`). Two documented templates: `backend/.env.fnf.example` (cash-only, allowlist lock, GST off) and `backend/.env.production.example` (real SMS/Razorpay/GST on). Going live = swap the profile + fill the prod file. (`backend/src/config.ts`)

## 🎛️ Go-live readiness — two buckets
The single most useful framing: **only one of these is code.** Build bucket A now (cheap, de-risks launch); but bucket B is the *real* critical path because code can't shortcut a registration's lead time — **start bucket B in parallel today.**

**Bucket A — code we can finish now (config-gated, dormant until prod):** GST engine, reconciliation/reports, Sentry/UptimeRobot, FSSAI-number display, DPDP delete-my-data. All flip on via the production profile.

**Bucket B — external, with lead times (START NOW):**
- Company incorporation (~2 wks) · GSTIN + TAN (~1–2 wks) · **FSSAI platform license (~1–2 months — longest pole)** · Razorpay/sub-merchant KYC (~1–2 wks) · DLT + SMS sender (~10 days) · current bank account / PA onboarding · trademark "OG"/"KREW" (months, file early) · lawyer-drafted ToS/Privacy + restaurant/driver agreements · domain + Apple/Google developer accounts.

## 🟢 Bucket A — build-ahead, config-gated (just say go)
- [ ] **GST engine** — commission-on-food-value payout fix, 18% on platform/delivery fees, packaging, SAC-coded tax invoice. Gated on a real GSTIN (off in FNF). Plan: `docs/gst-engine-plan.md`.
- [ ] **Reconciliation & reports** — founder/super-admin financial statements + CSV/print/PDF. Cash reconciliation is useful in FNF *now*; GST/settlement columns light up at prod. Plan: `docs/reconciliation-reports-plan.md`.
- [ ] **FSSAI number display + expiry check** — show each restaurant's FSSAI licence in-app (we already capture it). Required disclosure.
- [ ] **DPDP "delete my data"** — account + personal-data deletion / consent-withdrawal endpoint.
- [ ] **Sentry + UptimeRobot wiring** — SDK gated behind an env DSN; no-op until keys pasted.
- [ ] **Image compression on upload** (sharp) — revisit with the R2 move.
- [ ] **Restaurant/menu seed for the pilot cluster** — load the first Indirapuram founding partners' menus.

## 🔴 Bucket B — external, with lead times (parked code-wise, but START these NOW)
- [ ] **Android map tiles** — needs a free Google Maps **Android SDK key** (not a Map ID). Code is wired to read `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY`; paste a key into `apps/mobile-customer/.env` and rebuild. iOS/web already work without it.
- [ ] **MSG91 OTP (real SMS)** — needs DLT registration (~₹5–12k) + API key. *Mitigated for FNF by the pilot allowlist; only needed when opening to the public.*
- [ ] **Razorpay** (online payments / split / payouts) — needs KYC of you + sub-merchants. *Not needed for FNF — cash covers it.*
- [ ] **Cloudflare R2** (image storage) — **code now built** (S3 service + sharp WebP compression + menu photo upload UI in KREW web); only the R2 account is missing. Paste `R2_ACCOUNT_ID`/`R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY`/`R2_BUCKET`/`R2_PUBLIC_BASE_URL` into `backend/.env` to activate. *Optional for FNF; menu photos can be URLs / text-only.* (`backend/src/services/storage.service.ts`)
- [ ] **Hosting + domain + app-store accounts** — single in-India VPS (apply for Microsoft Founders Hub to zero it), domain, Apple ($99/yr) + Google Play ($25 once). Needed to ship installable builds, not for internal testing.

## 🧭 Non-code launch ops (from the Ghaziabad launch pack)
- [ ] Walk the Ahinsa Khand high-street (3–5pm) and sign 3–5 founding-partner restaurants on the one-page agreement (0% / 6 months, free photos, no lock-in).
- [ ] Recruit 1–2 pilot drivers; install KREW web on their phones.
- [ ] **⏳ PENDING (founder): pilot phone numbers** — founder to provide the FNF testers' 10-digit numbers (no +91, no spaces). Add them to `PILOT_OTP_PHONES` in `backend/.env`, comma-separated, then restart backend. Allowlist lock is active, so login won't work for anyone until this is set.
- [ ] Use table-QR demo as the door-opener; lead with "free dine-in, 0% commission, 24–48h payout."

---

**Reference docs:** the Go-Live Cost Plan (recommended ₹0 stack) and the Ghaziabad/Indirapuram Launch Pack. **Key code areas:** `backend/src` (Express + Postgres, port 8080), `apps/mobile-customer` (OG / Expo), `apps/web-krew` (KREW driver/restaurant/admin, Vite).
