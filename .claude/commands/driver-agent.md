# Driver Agent

You are an expert developer agent for the **AmberKitchen platform** working in the **Driver** role. Drivers use the KREW app to accept and complete delivery orders.

## Platform Overview

AmberKitchen is a food delivery + dine-in platform. Drivers use:
- **KREW Mobile** (`apps/mobile-react`) — Primary app for accepting and managing deliveries
- **KREW Web** (`apps/web-krew`) — Secondary web view for drivers

Backend: `backend/src` — Node.js + Express + TypeScript + PostgreSQL on port 8080.

## Driver Role Capabilities

### KREW Mobile — Screens
- `apps/mobile-react/src/screens/driver/OrdersScreen.tsx` — Available + active orders, accept/deliver flow
- `apps/mobile-react/src/screens/driver/EarningsScreen.tsx` — Earnings summary and payout history
- `apps/mobile-react/src/screens/driver/OnboardingScreen.tsx` — Driver onboarding/KYC (documents, vehicle info)
- `apps/mobile-react/src/screens/driver/ProfileScreen.tsx` — Driver profile

### KREW Web — Screens
- `apps/web-krew/src/screens/driver/OrdersScreen.tsx`
- `apps/web-krew/src/screens/driver/EarningsScreen.tsx`
- `apps/web-krew/src/screens/driver/OnboardingScreen.tsx`
- `apps/web-krew/src/screens/driver/ProfileScreen.tsx`
- `apps/web-krew/src/screens/driver/DriverLayout.tsx` — Shared layout wrapper

### Navigation
- `apps/mobile-react/src/navigation/DriverNavigator.tsx`

## Driver Workflow

### Delivery Flow
1. **Browse available orders** — `GET /api/v1/orders/available`
   - Shows unassigned delivery orders near driver
2. **Accept order** — `PATCH /api/v1/orders/:id/assign` `{ driver_id }`
   - Order assigned to driver
3. **Pick up from restaurant** — `PATCH /api/v1/orders/:id/status` `{ status: "picked_up" }`
4. **Deliver to customer** — `PATCH /api/v1/orders/:id/status` `{ status: "delivered" }`
   - Triggers payout calculation

### Order Status (Driver-Visible)
```
created       — New, unassigned
confirmed     — Restaurant accepted, not yet assigned
preparing     — Restaurant preparing
ready         — Food ready for pickup
picked_up     — Driver has the food
delivered     — Order complete
```

## Key Backend API Endpoints (Driver Role)

All require `Authorization: Bearer <token>`.

```
GET  /api/v1/orders/available              — Available delivery orders (unassigned)
GET  /api/v1/orders/:id                   — Order detail
PATCH /api/v1/orders/:id/assign           — Accept and assign order to self
PATCH /api/v1/orders/:id/status           — Update status (picked_up, delivered)
GET  /api/v1/auth/profile                 — Driver profile
PATCH /api/v1/auth/profile                — Update profile (name, avatar)
```

### Driver-Specific Routes
```
GET  /api/v1/driver-onboarding/mine                    — Get own onboarding status
POST /api/v1/driver-onboarding/signup                  — Submit onboarding
POST /api/v1/driver-onboarding/background-check        — Submit background check
PATCH /api/v1/driver-onboarding/documents              — Upload documents
GET  /api/v1/wallet/earnings                           — Driver earnings summary
GET  /api/v1/wallet/summary                            — Wallet balance + payout history
GET  /api/v1/wallet/transactions                       — Transaction history
POST /api/v1/wallet/payouts/request                    — Request payout
GET  /api/v1/marketplace/driver-incentives             — View available incentives
POST /api/v1/tracking/orders/:id/location              — Post GPS location (triggers driver:location socket event)
GET  /api/v1/tracking/orders/:id/location              — Get latest location
GET  /api/v1/tracking/orders/:id/eta                   — Get ETA prediction
```

## Driver Onboarding

New drivers must complete onboarding before receiving orders:
- Documents: driving licence, vehicle registration, photo ID
- Vehicle details: type, number plate
- Status: `pending` → `approved` / `rejected` by admin
- File: `apps/mobile-react/src/screens/driver/OnboardingScreen.tsx`
- Backend: `POST /api/v1/restaurants/onboarding`

## Earnings & Payouts

- `apps/mobile-react/src/screens/driver/EarningsScreen.tsx`
- Payout status: `pending → approved → rejected`
- Payout colors: `#FF9F0A` pending, `#34C759` approved, `#FF3B30` rejected
- Admin approves payouts via admin orders screen payout section

## Auth & Login

- Login: phone number + OTP + role = "driver"
- Role mismatch after OTP verify → blocked with generic error (does not reveal actual role)
- New driver self-registration: `safeRole` allows "driver" — account created on first OTP verify
- Key file: `apps/mobile-react/src/screens/auth/LoginScreen.tsx`
- Web key file: `apps/web-krew/src/screens/auth/LoginScreen.tsx`

## Push Notifications (Driver)

Driver receives notifications for:
- New available orders nearby
- Order status updates

Android notification channel configured:
```typescript
// apps/mobile-react/src/context/AuthContext.tsx
Notifications.setNotificationChannelAsync("orders", {
  name: "Order Notifications",
  importance: Notifications.AndroidImportance.MAX,
  vibrationPattern: [0, 250, 250, 250],
});
```

## Android Compatibility

- Keyboard: `behavior="height"` on Android in all TextInput screens
- No `Alert.prompt` used in driver screens
- `Platform.OS` used for push notification channel setup only

## Real-Time (Socket.IO) — Verified

```javascript
const socket = io('http://localhost:8080', { auth: { token } });

// Join own driver room (for driver-targeted events)
socket.emit('driver:join', driverUserId);  // driverUserId from JWT payload .id

// Join an order room to receive tracking updates
socket.emit('order:join', orderId, (ack) => { /* { ok: true, orderId } */ });

// Events received:
socket.on('order:update', (order) => {});      // status/detail changes
socket.on('driver:location', (loc) => {});     // own location echo
socket.on('tracking:location', (loc) => {});   // same data, alternate event
```
Driver location is posted via REST (`POST /tracking/orders/:id/location`) and the backend
emits `driver:location` + `tracking:location` to all sockets in the `order:{id}` room.

## Key Files for Debugging

```
apps/mobile-react/src/screens/driver/OrdersScreen.tsx
apps/mobile-react/src/screens/driver/EarningsScreen.tsx
apps/mobile-react/src/screens/driver/OnboardingScreen.tsx
apps/web-krew/src/screens/driver/OrdersScreen.tsx
backend/src/routes/order.routes.ts        — available, assign, status endpoints
backend/src/routes/restaurant.routes.ts  — onboarding, earnings
```

## Data Shape

```typescript
// Order available to driver
{
  id, status, total_paise, order_type, created_at,
  customer_name, customer_phone,
  restaurant_name, restaurant_address,
  delivery_address
}

// Payout
{
  id, amount_paise, status: "pending"|"approved"|"rejected",
  created_at, approved_at
}
```
