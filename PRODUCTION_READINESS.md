# Production Go-Live Readiness — Outstanding Items

Status of work needed to run KitchenFab **publicly live**, beyond the Friends & Family (FNF) pilot.
Source of truth: `KitchenFab_GoLive_Cost_Plan.pdf` (repo root) + end-to-end review June 2026.

**Legend:** ✅ done · 🟡 partial / needs config · ❌ not started

---

## A. Code changes (the PDF's 9 pre-launch items)

| # | Item | FNF status | Production requirement |
|---|------|-----------|------------------------|
| 1 | OTP provider | 🟡 FNF allowlist only (`PILOT_OTP_PHONES` returns code in response) | ❌ **Integrate MSG91** (WhatsApp-primary + SMS fallback). Azure Communication SMS does NOT serve India. Real users cannot log in without this. |
| 2 | OTP resend cooldown + hourly cap | ✅ done | — |
| 3 | Remove redundant `worker.js` | ✅ done | — |
| 4 | DB hot-path indexes | ✅ done (migration 014, verified live) | — |
| 5 | Drop pg pool 20 → 5 | ✅ done | — |
| 6 | Relax crons + client polling | ✅ done (crons → 5 min; web-krew polls → 30s) | — |
| 7 | Maps client-styled (no Map ID) + Socket.IO | ✅ done | Confirm live Google Maps SKU rates before scaling. |
| 8 | Image storage → Cloudflare R2 | 🟡 **code done**, not configured | ❌ Create R2 bucket + API token; set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL` in `backend/.env`; live upload test. |
| 9 | Payments — Razorpay | 🟡 basic collection wired | ❌ **Razorpay Route** (split-to-restaurant) + **RazorpayX payouts** (driver/restaurant) + daily batch settlements. |

---

## B. Accounts, registrations & infra (PDF setup order — external, long lead time)

| Item | Status | Notes |
|------|--------|-------|
| **DLT registration** (for SMS sender) | ❌ | ~Rs.5,900 + headers/templates, **~10 days lead** — start FIRST. Required for MSG91 SMS. |
| **Microsoft for Startups Founders Hub** ($5k credits) | ❌ | Zeroes out hosting cost. Apply early. |
| **Production VPS + Postgres** (Lightsail Mumbai / DO Bangalore, docker-compose) | ❌ | Move off local/dev DB. backend + DB + worker on one box at pilot scale. |
| **Domain** purchase | ❌ | For API + web + email. |
| **Apple Developer** ($99/yr) + **Google Play** ($25 once) | ❌ | Needed to ship the real apps. No commission on food orders. |
| **Razorpay sub-merchant KYC** (each restaurant) | ❌ | Required before Route splits can pay restaurants. |
| **Cloudflare R2** account + bucket | ❌ | See A.8. |

---

## C. Hardening, monitoring & quality (not pilot-blocking, needed for public)

| Item | Status | Notes |
|------|--------|-------|
| **Monitoring** — UptimeRobot + Sentry (free tiers) | ❌ | Wire before public traffic. |
| **Email** — Amazon SES | ❌ | Transactional email (~Rs.200/mo). |
| **Remove Azure Blob legacy** | 🟡 | `azure.service.ts` blob path superseded by R2; OCR/Face still reference Azure — replace or drop for KYC at scale. |
| **npm audit vulnerabilities** | ❌ | web-krew reported 5 high-severity; review post-pilot. |
| **mobile-customer `.npmrc`** (`legacy-peer-deps=true`) | ❌ | Avoids the Expo `@types/react` peer conflict on every install. |
| **Menu photo removal on edit** | 🟡 | Backend update uses `coalesce`, so clearing a photo doesn't persist (add/replace works). Add explicit null-clear for production. |
| **Restaurant photo-upload UI on mobile (KREW)** | ❌ | Web KREW upload UI done; mobile KREW upload is Phase 2 of menu-photos-agent. |

---

## D. Done & safe for FNF pilot (reference)

- ✅ OTP rate-limiting + FNF phone allowlist
- ✅ DB hot-path indexes (migration 014, verified)
- ✅ Connection pool right-sized
- ✅ Crons + client polling relaxed
- ✅ Live driver tracking (client-styled maps + Socket.IO)
- ✅ R2 storage service + sharp compression (code) + menu photo upload UI (web KREW)
- ✅ Menu onboarding via script (`scripts/import-chikcow-menu.mjs`) as a backup path

---

### Critical path to public launch (shortest order)
1. **DLT registration** (10-day lead — start now) → enables MSG91.
2. **MSG91 OTP** integration (item A.1).
3. **R2 creds** + live image test (item A.8).
4. **Production VPS + Postgres** + domain.
5. **Razorpay Route + RazorpayX** + restaurant KYC (item A.9).
6. **Monitoring + SES**, then app-store submissions.
