# KitchenFab E2E API suite

Full end-to-end test of the shared backend that OG (customer) and KREW
(restaurant/driver/admin/super_admin/delivery_admin) drive. 139 checks across 16
suites — every role, core CRUD, the order lifecycle, reorder → checkout snapshot,
sandbox payment + refund → wallet, auto-cancel → wallet refund, cancel → refund by
payment method (online full-total vs COD wallet-only), restaurant payouts, admin
reports, account deletion (privacy), RBAC negatives, and regression guards for the
restaurant-reject refund, cross-tenant isolation and order status transitions.

- `run.ts` — the suite (sequential, shares state across role flows)
- `framework.ts` — tiny HTTP + assertion helpers, JWT minting
- `seeds.ts` — well-known IDs from `scripts/seed.js`

## Run
See the step-by-step in `.claude/commands/e2e-test-agent.md` (or run `/e2e-test-agent`).
TL;DR from `backend/`:

```bash
export PGPASSWORD=password DATABASE_URL="postgres://ogapp:password@localhost:5432/ogapp"
dropdb -U ogapp -h localhost ogapp 2>/dev/null; createdb -U ogapp -h localhost ogapp
node scripts/migrate.js && node scripts/seed.js
export JWT_SECRET="e2e-test-secret-1234567890-abcdefghij" APP_PROFILE=fnf PORT=8099 \
  SERVICE_AREA_ENABLED=false \
  PILOT_OTP_PHONES="9999000001,9999000002,9999000003,9999000008"
node -e "require('ts-node/register'); require('./src/server.ts')" > /tmp/e2e-backend.log 2>&1 &
sleep 7
JWT_SECRET="e2e-test-secret-1234567890-abcdefghij" \
  E2E_BASE_URL="http://localhost:8099/api/v1" npx ts-node scripts/e2e/run.ts
```

Fresh DB per run (state-mutating + OTP cooldown). Exit 0 = green.
Do **not** `pkill -f server.ts` (matches its own line → SIGTERMs the shell);
use `fuser -k 8099/tcp`.
