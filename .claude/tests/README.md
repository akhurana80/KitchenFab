# AmberKitchen Automated Tests

Two test suites covering all 4 roles. Run from the repo root. Backend must be running on port 8080.

## Phase 1 — API + Logic Tests (48 tests)

```bash
node .claude/tests/phase1-api-tests.js
```

Covers: auth, OTP, all 4 role tokens, role access guards, restaurant menu CRUD,
order lifecycle, driver endpoints, customer wallet/rewards, super_admin protection,
input validation, role mismatch detection.

## Phase 4 — Socket.IO Event-Flow Tests (31 tests)

```bash
node .claude/tests/phase4-socket-tests.js
```

Covers: connection auth (no token → refused, bad JWT → refused), order room join with ack,
`tracking:joined` event, cross-user access control, `order:update` propagation after REST calls,
`driver:location` + `tracking:location` propagation, driver:join room.

## Test accounts (dev/local only)

| Role        | Phone         | Notes                              |
|-------------|---------------|------------------------------------|
| super_admin | 9871010828    |                                    |
| restaurant  | 9899302286    | Test restaurant, not Chik Chow     |
| driver      | 9222222222    |                                    |
| customer    | 9999000001    |                                    |

**NEVER use 9111000001 (Chik Chow — real pilot restaurant).**

## Prerequisites

- Backend running: `cd backend && node dist/server.js` (rebuild first: `npm run build`)
- PostgreSQL `amberkitchen` DB accessible
- `socket.io-client` available at `/node_modules/socket.io-client` (monorepo root)
- devCode returned in OTP response (dev SMS provider active)
