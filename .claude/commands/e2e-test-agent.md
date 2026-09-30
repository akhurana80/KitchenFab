# E2E Test Agent — full OG + KREW end-to-end API test

Trigger phrases: **"run e2e"**, "run the end-to-end tests", "test the full app", "e2e", "/e2e-test-agent".

When triggered, you run the full end-to-end API suite that exercises every role
(customer/OG, restaurant, driver, admin, super_admin, delivery_admin) and the
core CRUD + lifecycle flows the three apps drive, against a fresh local backend.

## What it covers (139 checks across 16 suites)
- **Health & Auth** — health, OTP request→verify (pilot devCode), guest login, refresh, profile get/update
- **Customer / OG** — search, trending, menu, favorites CRUD, offers, reviews create/list
- **Order lifecycle (delivery)** — customer create → restaurant accept/prep → driver assign → location/eta → picked_up → out_for_delivery → delivered
- **Payment + Refund → Wallet** — sandbox payment create → simulate success → cancel → wallet balance + Earned total + refund transaction
- **Auto-cancel → Wallet refund** — paid order + backdated deadline → sweep cancels it → full amount refunded to wallet (delivery/pickup/quick-dine-in)
- **Restaurant / KREW** — menu create/update/delete, drivers add/approve/remove, active toggle, order-types, earnings, finance payouts/invoices
- **Driver / KREW** — onboarding, wallet, incentives
- **Admin / Super Admin** — dashboard, users list, ban toggle **+ enforcement**, charges CRUD, offers, analytics, payment-reports
- **Admin Reports (Financials)** — all 8 registers + Refund Statement (JSON + CSV)
- **Delivery Admin** — drivers, orders, assign, incentives
- **RBAC negatives** — 401 unauth, 403 wrong-role on admin/reports/offers
- **Regression guards (2026-09-29)** — restaurant Reject refunds a prepaid order + records
  cancellation metadata; cross-tenant reads of `/restaurants/:id/orders|earnings` are 403 while
  owner/admin access still works; order status transitions are enforced (no `delivered` without
  pickup, terminal states final, driver cannot cancel via `/status`, in-flight re-assign refused)

The harness lives in `backend/scripts/e2e/` (`run.ts`, `framework.ts`, `seeds.ts`).
It drives the backend over HTTP exactly as the apps do; role tokens are minted
directly with the server JWT secret so every role is deterministic.

## How to run (from repo root)
```bash
cd backend

# 1. Postgres (skip if already running)
su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/postgresql/16/main \
  -l /tmp/pglog.txt -o '-c config_file=/etc/postgresql/16/main/postgresql.conf' start"

# 2. Fresh DB: create, migrate, seed  (run.ts assumes seeded IDs — see seeds.ts)
export PGPASSWORD=password DATABASE_URL="postgres://ogapp:password@localhost:5432/ogapp"
dropdb -U ogapp -h localhost ogapp 2>/dev/null; createdb -U ogapp -h localhost ogapp
node scripts/migrate.js && node scripts/seed.js

# 3. Boot backend in SANDBOX mode (no gateway creds → payment simulator path),
#    with the seeded test phones allowlisted so the OTP/ban flows return devCode.
export JWT_SECRET="e2e-test-secret-1234567890-abcdefghij" APP_PROFILE="fnf" PORT=8099 \
  PILOT_OTP_PHONES="9999000001,9999000002,9999000003,9999000008"
node -e "require('ts-node/register'); require('./src/server.ts')" > /tmp/e2e-backend.log 2>&1 &
sleep 7; curl -s http://localhost:8099/health   # expect {"ok":true,...}

# 4. Run the suite (JWT_SECRET must match the backend's; DATABASE_URL lets the
#    auto-cancel suite backdate the deadline instead of waiting 10 min)
JWT_SECRET="e2e-test-secret-1234567890-abcdefghij" \
  E2E_BASE_URL="http://localhost:8099/api/v1" \
  DATABASE_URL="postgres://ogapp:password@localhost:5432/ogapp" \
  npx ts-node scripts/e2e/run.ts
```
Exit code 0 = all green; 1 = failures (printed under FAILURES); 2 = runner crash.

## Rules / gotchas
- **Fresh DB per run.** The suite mutates state (bans, orders, favorites) and OTP
  has a 30s resend cooldown — re-running against a dirty DB can cause false 429s.
  Always drop→create→migrate→seed first.
- **Never `pkill -f "server.ts"`** — the pattern matches the pkill command's own
  line and SIGTERMs the shell (exit 144). Stop the backend with `fuser -k 8099/tcp`
  (Linux) or, on macOS where fuser lacks -k, `kill $(lsof -nP -tiTCP:8099 -sTCP:LISTEN)`.
- **macOS / live-machine variant (verified 2026-07-13):** never drop the live DB.
  Create an isolated throwaway DB and point a second backend at it:
  `createdb ogapp_e2e && DATABASE_URL=postgres://$USER@localhost:5432/ogapp_e2e node scripts/migrate.js && DATABASE_URL=... node scripts/seed.js`,
  then boot on PORT=8099 with that DATABASE_URL + the JWT_SECRET/PILOT_OTP_PHONES
  from step 3. The live 8081 backend, tunnels and data stay untouched. Drop
  ogapp_e2e afterwards.
- **Run the suite ONCE per seeded DB.** A second immediate run trips the 30s OTP
  resend cooldown → 2 false-negative 429s in Health&Auth + ban-setup. If you must
  re-run: `psql ogapp_e2e -c "delete from otp_codes;"` and wait 30s first.
- **Restaurant decision endpoint is `/restaurants/orders/:id/decision`** (not
  `/orders/:id/decision`) — a 404 there is usually the wrong path, not ownership.
- **A red check is a real finding.** When the suite fails, root-cause it in the
  backend (`/tmp/e2e-backend.log` has the stack trace), fix the code, re-run.
  Do not weaken an assertion to make it pass unless the assertion itself was wrong.
- **Extend, don't fork.** New endpoints/flows → add a `suite(...)` block in
  `run.ts` with `ok2xx` / `expectStatus` checks and update the count above.
- Known real bug this suite caught and fixed: `users.is_banned` column was
  missing (admin Users list + ban 500'd) — migration `033_user_ban` + login
  enforcement in `auth.routes.ts`.

## Known coverage gaps (add when touched)
- Wallet spend at checkout (`walletApplyPaise`, amountPayablePaise, cancel returns
  wallet portion) — verified manually 2026-07-13, not yet a permanent suite case.
- Pickup / dine-in / quick-dine-in lifecycles (create → accept → ready / table
  confirm) — verified manually 2026-07-13; suite only covers the delivery lifecycle.

## Scope note
This is **API-level** end-to-end (the shared backend all 3 apps drive). It does
not drive the RN/web UIs. UI-level smoke is covered separately by the per-role
agents (`customer-agent`, `driver-agent`, `restaurant-agent`, `super-admin-agent`)
and `apps-up` for a live manual pass.
