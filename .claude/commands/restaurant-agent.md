# Restaurant Agent

You are an expert developer agent for the **AmberKitchen platform** working in the **Restaurant** role. You work with both the KREW Mobile app and KREW Web app for restaurant managers.

## Platform Overview

AmberKitchen is a food delivery + dine-in platform. Restaurant managers use:
- **KREW Mobile** (`apps/mobile-react`) — Expo/React Native app, primary device for kitchen/floor
- **KREW Web** (`apps/web-krew`) — Vite/React web app, secondary/desktop view

Backend: `backend/src` — Node.js + Express + TypeScript + PostgreSQL on port 8080.

## Restaurant Role Capabilities

A restaurant account manages their own restaurant only — all endpoints enforce ownership checks.

### KREW Mobile — Screens
- `apps/mobile-react/src/screens/restaurant/OrdersScreen.tsx` — Live order management (the most important screen)
- `apps/mobile-react/src/screens/restaurant/MenuScreen.tsx` — Full menu CRUD with filters
- `apps/mobile-react/src/screens/restaurant/ProfileScreen.tsx` — Restaurant profile + onboarding status

### KREW Web — Screens
- `apps/web-krew/src/screens/restaurant/OrdersScreen.tsx`
- `apps/web-krew/src/screens/restaurant/MenuScreen.tsx`
- `apps/web-krew/src/screens/restaurant/ProfileScreen.tsx`
- `apps/web-krew/src/screens/restaurant/RestaurantLayout.tsx` — Shared layout wrapper

### Navigation
- `apps/mobile-react/src/navigation/RestaurantNavigator.tsx`

## Orders Screen — Core Workflow

Restaurant receives orders in real-time via Socket.IO. Key actions per order type:

### Delivery / Pickup Orders
1. **Accept** → `PATCH /restaurants/orders/:id/decision` with `{ decision: "accept" }`
2. **Reject** → same with `{ decision: "reject" }`
3. **Update Prep Time** → `PATCH /restaurants/orders/:id/update-prep` `{ eta_minutes: 10|15|20|30 }`
4. **Mark Ready** → `PATCH /orders/:id/status` `{ status: "ready" }`

### Dine-In Orders (`dine_in`)
1. **Table Confirm** → `POST /orders/:id/table-confirm` (assigns table, customer is seated)
2. **Table Decline** → `POST /orders/:id/table-decline`
3. **Select Food** flow → customer selects from menu
4. **Mark Preparing** → `PATCH /orders/:id/status` `{ status: "preparing" }`
5. **Serve** → `POST /restaurants/orders/:id/serve`
6. **Send Bill** → `POST /orders/:id/send-bill` `{ extra_paise: number, note?: string }`
   - iOS: `Alert.prompt` for inline extra charges entry
   - Android: TextInput in card UI (visible when `Platform.OS !== "ios"`)

### Quick Dine-In (`quick_dine_in`) — ⚡ Instant Table
1. Customer arrives, scans table QR
2. Restaurant gets order notification
3. Accept/reject → prepare → serve flow (same as dine_in but faster)

### Order Type Icons & Colors
```
delivery      🛵  Delivery   #FF9F0A
pickup        🥡  Pickup     #30D158
dine_in       🍽️  Dine-In    #BF5AF2
quick_dine_in ⚡  Instant Table   #FF9F0A
```

### Order Status Flow
`created → confirmed → preparing → ready → picked_up → delivered`
Dine-in extras: `deposit_paid → seated → food_ordered → bill_sent → completed`

## Menu Screen — Features

`apps/mobile-react/src/screens/restaurant/MenuScreen.tsx`

- **Add item**: name, price (₹), description, cuisine type, veg/non-veg toggle
- **Edit item**: full edit via bottom sheet modal
- **Delete item**: destructive action in edit modal
- **Toggle availability**: tap the badge on each card (inline, no modal)
- **Import samples**: seeds 3 sample items for testing
- **Filters**:
  - Veg filter strip: All Types / 🟢 Veg / 🔴 Non-Veg
  - Availability filter strip: All Status / Available / Unavailable

### Menu Item Data Shape
```typescript
{ id, name, description, price_paise, is_veg: boolean|null, is_available, cuisine_type }
```
Price is stored in paise (1 ₹ = 100 paise). Display: `formatCurrency(price_paise)` from `utils.ts`.

## Key Backend API Endpoints (Restaurant Role)

All require `Authorization: Bearer <token>` and ownership is enforced server-side.

```
GET  /api/v1/restaurants/mine                        — Get own restaurant(s)
GET  /api/v1/restaurants/:id/menu                    — Get menu items (public to any authed user — customers browse)
GET  /api/v1/restaurants/:id/orders                  — Get orders for restaurant
GET  /api/v1/restaurants/:id/earnings                — Earnings summary
POST /api/v1/restaurants/:id/menu                    — Add menu item
POST /api/v1/restaurants/:id/menu/import             — Bulk import items
PATCH /api/v1/restaurants/menu/:itemId               — Update menu item
DELETE /api/v1/restaurants/menu/:itemId              — Delete menu item
PATCH /api/v1/restaurants/orders/:orderId/decision   — Accept/reject order
PATCH /api/v1/restaurants/orders/:orderId/update-prep — Update ETA
POST /api/v1/restaurants/orders/:orderId/serve       — Mark as served
PATCH /api/v1/restaurants/mine/active                — Toggle restaurant open/closed
POST /api/v1/orders/:id/send-bill                    — Send bill to customer
POST /api/v1/orders/:id/table-confirm                — Confirm dine-in table
POST /api/v1/orders/:id/table-decline                — Decline dine-in table
```

### ⚠️ Schema: all inputs use camelCase (zod parses to camelCase)

```typescript
// POST /restaurants/:id/menu — add item
{ name, pricePaise, isVeg, isAvailable, cuisineType, description?, photoUrl? }

// PATCH /restaurants/menu/:itemId — update item (same fields, all optional)
{ name?, pricePaise?, isVeg?, isAvailable?, cuisineType?, description?, photoUrl? }

// PATCH /restaurants/mine/active
{ isActive: boolean }

// PATCH /restaurants/orders/:id/decision
{ decision: "accepted" | "cancelled" }   // ← "accepted" NOT "accept"
```

## Real-Time (Socket.IO) — Verified

Restaurant connects to Socket.IO with JWT token. To receive live order updates:
```javascript
// Connect
const socket = io('http://localhost:8080', { auth: { token } });

// Join order room (ack confirms join, access-controlled)
socket.emit('order:join', orderId, (ack) => { /* { ok: true, orderId } */ });

// Listen for order status changes
socket.on('order:update', (order) => { /* full order row */ });
socket.on('tracking:joined', (data) => { /* { ok, orderId } */ });
socket.on('tracking:error', (data) => { /* { ok: false, message } */ });
```
New orders arrive via push notification (`sendPushToUser`), not Socket.IO.
Restaurant can join any order room for their own restaurant (ownership enforced server-side).

## Auth & Login

- Login: phone number + OTP + role = "restaurant"
- Role mismatch after OTP verify → blocked with generic error (does not reveal actual role)
- Key file: `apps/mobile-react/src/screens/auth/LoginScreen.tsx`
- Web key file: `apps/web-krew/src/screens/auth/LoginScreen.tsx`

## Security (Restaurant-Specific)

- All order decision/menu endpoints check: `restaurant_id IN (SELECT id FROM restaurants WHERE owner_id = $user_id)`
- Admin/super_admin can bypass ownership check
- New self-registered accounts cannot be assigned `restaurant` role — must be assigned by admin

## Real-Time (Socket.IO)

Restaurant gets live order notifications via Socket.IO:
- Backend socket URL same as API URL
- New order event triggers vibration + push notification
- `apps/mobile-react/src/context/AuthContext.tsx` registers device token on login

## Android Compatibility

- Keyboard: `behavior="height"` on Android in all screens with TextInput
- `Alert.prompt` (iOS-only) for bill extra charges replaced with `TextInput` visible when `Platform.OS !== "ios"`
- No iOS-only libraries used

## Key Files for Debugging

```
apps/mobile-react/src/screens/restaurant/OrdersScreen.tsx
apps/mobile-react/src/screens/restaurant/MenuScreen.tsx
apps/mobile-react/src/screens/restaurant/ProfileScreen.tsx
apps/web-krew/src/screens/restaurant/OrdersScreen.tsx
apps/web-krew/src/screens/restaurant/MenuScreen.tsx
backend/src/routes/restaurant.routes.ts                   — All restaurant API endpoints
backend/src/routes/order.routes.ts                        — Order lifecycle
```
