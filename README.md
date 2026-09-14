# Kitchen — Food Delivery Platform

A full-stack multi-role food delivery platform for restaurants, drivers, customers, and platform admins. Built with Node.js + PostgreSQL on the backend and three separate frontend apps.

---

## Apps at a Glance

| App | Stack | Roles | Path |
|-----|-------|-------|------|
| **KREW Mobile** | React Native + Expo 56 | Restaurant, Driver, Customer, Admin | `apps/mobile-react/` |
| **KREW Web** | React 19 + Vite 7 + Tailwind | Restaurant, Driver, Admin | `apps/web-krew/` |
| **OG Customer App** | React Native + Expo (mobile-customer) | Customer | `apps/mobile-customer/` |
| **Angular UI** *(legacy)* | Angular | Admin, Customer | `apps/angular-ui/` |
| **Backend API** | Node.js + TypeScript + PostgreSQL | — | `backend/` |

---

## KREW Mobile (`apps/mobile-react/`)

React Native Expo 56 app for **iPhone and Android**. Handles restaurant operations, driver deliveries, customer ordering, and admin oversight.

**Tech:** React Native 0.85 · React 19 · Expo SDK 56 · React Navigation · Socket.io · Expo SecureStore · Firebase Push Notifications

### Restaurant Role
- **Orders** — 5-tab order board (Delivery / Pickup / Dine-in / Quick Dine-in / History); per-tab action badges; live 15s polling; accept/decline/status-update flow; "In Progress" section separator; customer & driver contact chips with WhatsApp + Call; bill sending with extra charges; prep-time ETA; table confirmation; vibration alerts for new orders
- **Menu** — Add / edit / delete items; name, price, description, cuisine type, veg/non-veg flag, availability toggle; bulk import via `api.importMenuItems`; bottom-sheet edit modal
- **Profile** — Restaurant onboarding form (name, address, phone, FSSAI, GST, bank last-4); approval + onboarding status badges; open/closed toggle; earnings summary (orders, gross revenue, estimated payout); avatar picker

### Driver Role
- **Orders** — Available order list with accept flow; multi-step delivery tracker (Accepted → Picked Up → En Route → Delivered); wallet summary strip; incentive cards with target progress; pulsing dot for active step
- **Earnings** — Wallet balance; transaction history with credit/debit labels; earnings breakdown
- **Onboarding** — Aadhaar front/back upload with OCR verification; selfie with face-match; bank account + UPI ID; referral code; multi-step upload progress
- **Profile** — Driver info, vehicle details, approval status, logout

### Customer Role
- Home, restaurant discovery, cart, checkout, live order tracking (Google Maps), order history, reorder, push notifications

### Admin / Super Admin / Delivery Admin Roles
- Dashboard with platform KPIs and order pipeline
- Global order management, user management, driver approval
- Restaurant registry and approval workflows
- Fleet management and driver assignment

---

## KREW Web (`apps/web-krew/`)

Browser-based operations dashboard — same feature set as KREW Mobile for restaurant and driver roles. Built with Vite for fast refresh and Tailwind for the shared dark-theme design system.

**Tech:** React 19 · TypeScript · Vite 7 · React Router 7 · Tailwind CSS 3.4 · Socket.io-client

### Restaurant Role
- **Orders** — 5-tab board (Delivery / Pickup / Dine-in / Quick Dine-in / History); action badges; `historyTotal` from server; history type-filter bar; "In Progress" separator; customer + driver call/WhatsApp links; 15s polling
- **Menu** — Full CRUD; veg/non-veg toggle; cuisine type; availability badge; bulk import sample items
- **Profile** — Onboarding form with phone/FSSAI/GST/bank validation matching mobile exactly; approval + onboarding status badges; open/closed toggle; earnings card; avatar upload

### Driver Role
- Orders, Earnings, Onboarding, Profile — feature-for-feature match with mobile app

### Admin / Super Admin / Delivery Admin Roles
- Dashboard, Users, Orders, Restaurants, Operations (super admin), Fleet (delivery admin), Profile

### Run locally
```bash
cp apps/web-krew/.env.example apps/web-krew/.env
# Set VITE_API_BASE_URL=http://localhost:8080
cd apps/web-krew && npm install && npm run dev
```

---

## OG Customer App (`apps/mobile-customer/`)

React Native + Expo app for **iPhone and Android** — the production customer app for ordering, checkout, payments, persistent auth, and live tracking.

```bash
cd apps/mobile-customer && npm install && npm start
```

---

## Backend API (`backend/`)

Node.js 24 + TypeScript + Express 5 REST API with Socket.IO for real-time events.

**Key features:**
- OTP login (MSG91 SMS + WhatsApp; dev/pilot delivers the code in-response) + Google Sign-In
- Role-based JWT auth (customer, driver, restaurant, admin, super_admin, delivery_admin)
- PhonePe, Paytm, Razorpay payment adapters with webhook replay protection
- Idempotent order creation; rules-based cancellation; partial refunds
- Driver load balancing and best-driver assignment
- Wallet system: earnings, transactions, payout requests, admin processing
- AI demand prediction jobs (zone / cuisine / hour forecasts)
- Google Places API integration for Delhi NCR / Ghaziabad restaurants
- Restaurant + menu search: keyword, cuisine, veg/non-veg, rating, price, distance
- Trending restaurant ranking (demand, ratings, distance, ETA)
- Push notifications via Expo Push / Firebase Cloud Messaging
- Cloudflare R2 (S3-compatible, zero-egress) for document / avatar / menu-image uploads
- Aadhaar last-4 + selfie capture for driver onboarding (automated OCR / face-match is scaffolded but not yet enabled — see the workforce privacy notice)
- Versioned `/api/v1` routes; CORS allow-list; rate limiting; audit logs; health checks

---

## Database (`database/`)

PostgreSQL. Schema and numbered migrations in `database/migrations/`.

```bash
npm run db:migrate   # run all pending migrations
npm run db:seed      # load development seed data
npm run db:backup    # pg_dump to timestamped file
```

---

## Design System

All apps share the same dark-theme tokens:

| Token | Value |
|-------|-------|
| Background | `#0A0A0A` |
| Surface / Card | `#141414` |
| Border | `#1E1E1E` / `#2A2A2A` |
| Primary (red) | `#FF3B30` |
| Success (green) | `#34C759` |
| Warning (amber) | `#FF9F0A` |
| Info (blue) | `#0A84FF` |
| Accent (purple) | `#BF5AF2` |

---

## Local Development

### 1. Backend
```bash
cp backend/.env.example backend/.env
# Fill in DATABASE_URL, JWT_SECRET, provider credentials
docker compose -f infra/docker-compose.yml up --build
npm run db:migrate
npm run db:seed
npm run backend:dev
```

### 2. KREW Web
```bash
cp apps/web-krew/.env.example apps/web-krew/.env
# Set VITE_API_BASE_URL=http://localhost:8080
cd apps/web-krew && npm install && npm run dev
```

### 3. KREW Mobile (React Native)
```bash
cp apps/mobile-react/.env.example apps/mobile-react/.env
# Set EXPO_PUBLIC_API_BASE_URL=http://localhost:8080
npm run mobile:start    # Expo dev server
npm run mobile:ios      # iOS Simulator
npm run mobile:android  # Android Emulator
```

### 4. Angular UI (legacy)
```bash
npm run ui:start
```

---

## All NPM Scripts

```bash
npm run backend:dev          # Start backend in watch mode
npm run backend:build        # TypeScript compile
npm run backend:worker       # Run background jobs worker
npm run ui:start             # Angular UI dev server
npm run mobile:start         # KREW Mobile — Expo dev server
npm run mobile:ios           # KREW Mobile — iOS Simulator
npm run mobile:android       # KREW Mobile — Android Emulator
npm run db:migrate           # Apply pending DB migrations
npm run db:seed              # Seed dev data
npm run db:backup            # Postgres backup
npm run test:smoke           # Backend smoke tests
npm run test:load            # Load test (k6)
npm run check:app-parity     # Mobile vs web feature parity report
```

---

## Deployment

**Go-live target (per `KitchenFab_GoLive_Cost_Plan.pdf`):** a single in-India VPS (AWS Lightsail Mumbai / DigitalOcean Bangalore) running the backend + PostgreSQL + worker via `docker-compose`, with Cloudflare R2 for images, MSG91 for OTP, and Razorpay (Route + RazorpayX) for payments/payouts. No Azure — Azure SMS does not serve Indian numbers.

**CI** runs on GitHub Actions (`.github/workflows/ci.yml`) on Node 24, on every push/PR to `main`:
- `backend-e2e` — backend typecheck → migrate → seed → boots the sandbox server and runs the full end-to-end API suite (117 checks)
- `typecheck-mobile-react`, `typecheck-mobile-customer`, `typecheck-web-krew` — `tsc --noEmit` per app

There is no automated deploy workflow yet (the old `azure-deploy.yml` was removed — the stack was never on Azure). Deploy is manual to the VPS for now.

---

## Docs

| Doc | Path |
|-----|------|
| API contract (OpenAPI) | `docs/openapi.yaml` |
| Launch runbook | `docs/launch-runbook.md` |
| Security checklist | `docs/security-checklist.md` |
| Mobile app guide | `docs/mobile-app.md` |
| Customer app demo guide | `docs/mobile-customer-demo.md` |
| App feature parity | `docs/app-feature-parity.md` |
