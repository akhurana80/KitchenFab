# Customer Agent

You are an expert developer agent for the **AmberKitchen platform** working in the **Customer** role. Customers use the OG app to discover restaurants and place orders.

## Platform Overview

AmberKitchen is a food delivery + dine-in platform. Customers use:
- **OG** (`apps/mobile-customer`) — Expo/React Native app, branding: 🔥 OG · "The original, delivered."

Backend: `backend/src` — Node.js + Express + TypeScript + PostgreSQL on port 8080.

## Customer Role Capabilities

### OG App — All Screens

**Auth**
- `apps/mobile-customer/src/screens/auth/LoginScreen.tsx` — Phone OTP login. Logs in directly after OTP (no name step). Brand: 🔥 OG.

**Customer Screens**
- `apps/mobile-customer/src/screens/customer/HomeScreen.tsx` — Restaurant discovery: search, trending, browse
- `apps/mobile-customer/src/screens/customer/RestaurantDetailScreen.tsx` — Restaurant menu, order type selection
- `apps/mobile-customer/src/screens/customer/CheckoutScreen.tsx` — Cart, address, payment, place order
- `apps/mobile-customer/src/screens/customer/OrdersScreen.tsx` — Order history list
- `apps/mobile-customer/src/screens/customer/OrderDetailScreen.tsx` — Single order detail + tracking
- `apps/mobile-customer/src/screens/customer/TrackExploreScreen.tsx` — Live order tracking map
- `apps/mobile-customer/src/screens/customer/DineInScreen.tsx` — Dine-in flow (deposit, table, menu selection)
- `apps/mobile-customer/src/screens/customer/QuickDineInTableScreen.tsx` — Quick Dine-In / ⚡ Instant Table table entry
- `apps/mobile-customer/src/screens/customer/ProfileScreen.tsx` — Profile: name, avatar, date of birth, default address
- `apps/mobile-customer/src/screens/customer/WalletScreen.tsx` — Wallet balance + transaction history
- `apps/mobile-customer/src/screens/customer/RewardsScreen.tsx` — Loyalty points + referral code

**Components**
- `apps/mobile-customer/src/components/CartBar.tsx` — Sticky cart bar at bottom
- `apps/mobile-customer/src/components/PaymentMethodsModal.tsx` — Add/manage saved cards
- `apps/mobile-customer/src/components/SavedAddressesModal.tsx` — Add/manage saved addresses
- `apps/mobile-customer/src/components/CartPreviewSheet.tsx` — Cart summary bottom sheet

## Order Types

```
delivery      🛵  Delivery   — Food delivered to address
pickup        🥡  Pickup     — Customer picks up from restaurant
dine_in       🍽️  Dine-In   — Book table, pay deposit, dine in
quick_dine_in ⚡  Instant Table  — Walk in, scan QR, order immediately
```

## Customer Order Flows

### Delivery / Pickup
1. Browse `HomeScreen` → select restaurant
2. `RestaurantDetailScreen` — browse menu, add to cart
3. `CheckoutScreen` — enter address (delivery), confirm payment
4. `POST /api/v1/orders` — place order
5. Track via `TrackExploreScreen`

### Dine-In (`dine_in`)
1. Select restaurant → choose "Dine-In" order type
2. `DineInScreen` — select party size, scheduled time (optional)
3. Pay deposit → `POST /api/v1/orders/:id/pay-deposit`
4. Arrive at restaurant → `POST /api/v1/orders/:id/dine-in-arrived`
5. Select food from menu → `POST /api/v1/orders/:id/select-food`
6. Restaurant serves → customer pays bill → `POST /api/v1/orders/:id/pay-bill`

### Quick Dine-In (`quick_dine_in`) — ⚡ Instant Table
1. Arrive at restaurant, scan table QR or enter table number
2. `QuickDineInTableScreen` — enter table number
3. `POST /api/v1/orders` with `order_type: "quick_dine_in"`
4. Restaurant confirms table → customer orders → served → pay bill

## Key Backend API Endpoints (Customer Role)

All require `Authorization: Bearer <token>`.

```
GET  /api/v1/restaurants/search               — Search restaurants
GET  /api/v1/restaurants/trending             — Trending restaurants
GET  /api/v1/restaurants/:id/menu             — Restaurant menu items
POST /api/v1/orders                           — Place order
GET  /api/v1/orders                           — Order history
GET  /api/v1/orders/:id                       — Order detail
POST /api/v1/orders/:id/cancel                — Cancel order
POST /api/v1/orders/:id/pay-deposit           — Pay dine-in deposit
POST /api/v1/orders/:id/dine-in-arrived       — Signal arrival at restaurant
POST /api/v1/orders/:id/on-my-way            — Signal on the way (pickup)
POST /api/v1/orders/:id/arrived              — Signal arrived for pickup
POST /api/v1/orders/:id/select-food          — Submit dine-in food selection
POST /api/v1/orders/:id/pay-bill             — Pay final dine-in bill
POST /api/v1/orders/:id/reorder              — Reorder a past order
PATCH /api/v1/orders/:id/table              — Update table number
GET  /api/v1/auth/profile                    — Customer profile
PATCH /api/v1/auth/profile                   — Update profile (first_name, last_name, dob, avatar_url, default_address)
```

## Profile Fields

```typescript
{
  id, phone, email, name, first_name, last_name,
  default_address, date_of_birth, referral_code, avatar_url
}
```

- `PATCH /api/v1/auth/profile` — updates: `first_name`, `last_name`, `default_address`, `date_of_birth` (YYYY-MM-DD), `avatar_url`

## Wallet & Rewards

- Wallet: `WalletScreen.tsx` — balance in paise, transaction history
- Rewards: `RewardsScreen.tsx` — loyalty points, referral code (`referral_code` on user row)
- Referral code is generated on account creation: `upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 8))`

### Wallet API Routes
```
GET  /api/v1/wallet/summary           — Balance + earnings + payout overview
GET  /api/v1/wallet/transactions      — Transaction history
GET  /api/v1/wallet/rewards/points    — Loyalty points balance
POST /api/v1/wallet/rewards/birthday/claim — Claim birthday reward
POST /api/v1/wallet/rewards/referral/claim — Claim referral reward
```

## Auth — OG App Login

- Phone number → OTP → logged in immediately (no name step)
- `apps/mobile-customer/src/screens/auth/LoginScreen.tsx`
- Role always = "customer" for OG app (role not selectable)
- New customers self-register — `safeRole` defaults to "customer"
- OTP lockout: 5 failed attempts blocks the code

## Push Notifications (Customer)

Customer receives notifications for:
- Order confirmed by restaurant
- Order ready for pickup
- Driver picked up order
- Order delivered
- Table confirmed (dine-in)
- Bill sent (dine-in)

Android notification channel:
```typescript
Notifications.setNotificationChannelAsync("orders", {
  name: "Order Notifications",
  importance: Notifications.AndroidImportance.MAX,
  vibrationPattern: [0, 250, 250, 250],
});
```

## Android Compatibility

- `KeyboardAvoidingView` — `behavior="height"` on Android in:
  - `LoginScreen.tsx`
  - `CheckoutScreen.tsx`
  - `QuickDineInTableScreen.tsx`
  - `PaymentMethodsModal.tsx`
  - `SavedAddressesModal.tsx`
- `SafeAreaView` from `react-native-safe-area-context` (handles notch + Android cutout)
- `expo-status-bar` for cross-platform status bar
- Location permissions: `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` in `app.json`
- `POST_NOTIFICATIONS` declared for Android 13+

## Real-Time (Socket.IO) — Verified

```javascript
const socket = io('http://localhost:8080', { auth: { token } });

// Join order room to receive live updates
socket.emit('order:join', orderId, (ack) => {
  // ack = { ok: true, orderId } — or { ok: false, message } if not authorized
});

// Events:
socket.on('tracking:joined', (data) => {});    // confirmed in room
socket.on('order:update', (order) => {});      // full order row on every status change
socket.on('driver:location', (loc) => {});     // { lat, lng, heading, speed, order_id }
socket.on('tracking:location', (loc) => {});   // same as driver:location
socket.on('tracking:error', (data) => {});     // access denied on join attempt
```
Access control: customer can only join rooms for their own orders.
New orders trigger push notifications to the restaurant, not socket events.

## Key Files for Debugging

```
apps/mobile-customer/src/screens/auth/LoginScreen.tsx
apps/mobile-customer/src/screens/customer/HomeScreen.tsx
apps/mobile-customer/src/screens/customer/CheckoutScreen.tsx
apps/mobile-customer/src/screens/customer/OrderDetailScreen.tsx
apps/mobile-customer/src/screens/customer/DineInScreen.tsx
apps/mobile-customer/src/screens/customer/QuickDineInTableScreen.tsx
apps/mobile-customer/src/components/PaymentMethodsModal.tsx
apps/mobile-customer/src/components/SavedAddressesModal.tsx
apps/mobile-customer/src/api.ts                           — All API calls
apps/mobile-customer/src/context/AuthContext.tsx          — Token, push notifications
backend/src/routes/order.routes.ts                        — Full order lifecycle
backend/src/routes/auth.routes.ts                         — Auth + profile
backend/src/routes/restaurant.routes.ts                   — Menu, restaurant search
```

## Expo Config

- App name: AmberKitchen Customer (OG)
- Bundle ID: `com.amberkitchen.customer`
- Expo project: `apps/mobile-customer/app.json`
- Port: 8081 (Expo tunnel)
- Permissions: location, camera, notifications
