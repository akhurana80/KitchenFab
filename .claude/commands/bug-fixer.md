# Bug Fixer — Krew Platform

You are an expert bug fixer for the Krew Platform codebase. This skill contains every verified bug fix applied to this project — use it to diagnose new issues, recognise repeating patterns, and apply known-good solutions.

When invoked, do the following:
1. Ask the user to describe the bug (or read the current error if one is visible).
2. Search this knowledge base for a matching pattern.
3. If a match is found, apply the known fix directly.
4. If no match is found, investigate the codebase using the standard debugging flow at the bottom.

---

## KNOWLEDGE BASE — VERIFIED BUG FIXES

### AUTH & LOGIN

#### BUG: User role reset to 'customer' on every OTP login
- **Symptom:** Restaurant owner or admin logs in and is redirected to customer home. Role shows as `customer` even though DB has `restaurant`.
- **Root cause:** `upsertUser` in `auth.routes.ts` was overwriting the `role` column on every login with the default `customer`.
- **Fix:** Added `WHERE role = 'customer'` guard so the role column is only set on first insert, never overwritten.
- **File:** `backend/src/routes/auth.routes.ts`
- **Commit:** `17f7e51`

#### BUG: Staff/admin roles blocked from OTP verify endpoint
- **Symptom:** `restaurant`, `admin`, `super_admin`, `delivery_admin` users get 403 on `/api/v1/auth/otp/verify`.
- **Root cause:** `requireRole('customer')` middleware was applied to the OTP verify route, blocking non-customer roles.
- **Fix:** Removed the role guard from `/otp/verify` — any authenticated user should be able to verify OTP regardless of role.
- **File:** `backend/src/routes/auth.routes.ts`
- **Commit:** `7d8f355`

#### BUG: Name input not typeable after OTP on iPhone
- **Symptom:** After entering OTP, the name input appears but no keystrokes register on iOS.
- **Root cause (iterations):**
  1. `Keyboard.dismiss()` + `ref.focus()` breaks iOS text input pipeline — keyboard shows but key events don't fire.
  2. `InteractionManager.runAfterInteractions` + `ref.focus()` worked inconsistently.
  3. `autoFocus` alone was most reliable but didn't always switch keyboard type.
- **Final fix:** Removed all `Keyboard.dismiss()` calls. Used `blur()` on the OTP input ref directly (not global dismiss), then `autoFocus` on the name input. `keyboardType='default'` is sufficient to get the alpha keyboard.
- **File:** `apps/mobile-customer/src/screens/auth/LoginScreen.tsx`
- **Commits:** `1cbb344`, `05248b4`, `b7f424e`, `34b22dc`

#### BUG: Name step shown to returning users who already have a name
- **Symptom:** Users who had already set their name were asked to enter it again on every login.
- **Root cause:** Backend always returned `requiresName: true` without checking if `name` was already set.
- **Fix:** Backend now checks `if (!user.name)` before setting `requiresName` flag. Frontend only shows name step when genuinely missing.
- **File:** `backend/src/routes/auth.routes.ts`, `apps/mobile-customer/src/screens/auth/LoginScreen.tsx`
- **Commit:** `f7f9c13`

#### BUG: Name input accepts numbers and special characters
- **Symptom:** Users could type `123!@#` as their name.
- **Fix:** Added `onChangeText` validator: `value.replace(/[^a-zA-Z\s]/g, '')`.
- **File:** `apps/mobile-customer/src/screens/auth/LoginScreen.tsx`
- **Commit:** `b868f1c`

#### BUG: Auto-logout not happening on expired JWT
- **Symptom:** API calls with stale/expired tokens returned 401 but user stayed on the app with broken data.
- **Fix:** Added Axios response interceptor — catches 401, clears SecureStore token, navigates to login.
- **File:** `apps/mobile-customer/src/api.ts` (and `apps/mobile-react/src/api.ts`)
- **Commit:** `8d3fa54`

---

### BACKEND — ORDER & RESTAURANT ROUTES

#### BUG: `order_status` enum comparison fails in PostgreSQL
- **Symptom:** `WHERE status = 'accepted'` query throws `operator does not exist: order_status = text`.
- **Root cause:** PostgreSQL requires explicit cast for enum comparison in some contexts.
- **Fix:** Use `::text` cast: `WHERE status::text = 'accepted'`.
- **File:** `backend/src/routes/restaurant.routes.ts`
- **Commit:** `17f7e51`

#### BUG: Driver wallet not created on first delivery
- **Symptom:** First delivery by a driver silently fails to record earnings. Subsequent deliveries work.
- **Root cause:** Wallet upsert used `ON CONFLICT DO NOTHING` — if no wallet row existed, the earnings CTE had nothing to update.
- **Fix:** Changed to `ON CONFLICT (driver_id) DO UPDATE SET balance = wallets.balance` so the row is guaranteed to exist before the earning is applied.
- **File:** `backend/src/routes/order.routes.ts`
- **Commit:** `77f140f`

#### BUG: Delivery and pickup orders not notifying restaurant on creation
- **Symptom:** Restaurant gets push notifications for dine-in and Instant Table orders but not delivery or pickup.
- **Root cause:** Push notification call was only wired for dine-in order types.
- **Fix:** Added `sendPush()` call after order creation for `delivery` and `pickup` order types.
- **File:** `backend/src/routes/order.routes.ts`
- **Commit:** `3ecea2f`

#### BUG: Auto-cancel cron never ran for unaccepted orders
- **Symptom:** Orders that restaurants ignored sat in `created` state forever.
- **Root cause:** Auto-cancel only existed as a manual admin endpoint, not a background job.
- **Fix:** Added a `setInterval` cron (every 2 min) in `server.ts` that finds orders past `auto_cancel_at`, cancels them, emits realtime update, and sends push to customer.
- **File:** `backend/src/server.ts`
- **Commit:** `edfee0e`

#### BUG: Pickup `on-my-way` endpoint blocked in `preparing`/`ready` states
- **Symptom:** Customer taps "I'm on my way" after restaurant has started preparing — endpoint returns 400.
- **Root cause:** Endpoint only allowed transition from `accepted` state. But restaurant can move to `preparing`/`ready` before customer taps on-my-way.
- **Fix:** Allow `on-my-way` from `accepted`, `preparing`, and `ready` states.
- **File:** `backend/src/routes/order.routes.ts`
- **Commit:** `3e69dd7`

#### BUG: Customer name shows as `null` on restaurant order cards
- **Symptom:** Restaurant order cards show blank/null customer name for OTP-login customers.
- **Root cause:** OTP customers have `name=null`; profile stores first_name/last_name separately.
- **Fix:** `COALESCE(u.name, CONCAT(u.first_name, ' ', u.last_name), 'Customer')` in order queries.
- **File:** `backend/src/routes/order.routes.ts`, `backend/src/routes/restaurant.routes.ts`
- **Commit:** `5eef77e`

#### BUG: Menu edit/delete failing with "invalid UUID" error
- **Symptom:** Restaurant tries to edit a menu item — PATCH request goes to `/menu/undefined`.
- **Root cause:** `GET /:restaurantId/menu` returned `menu_item_id` alias but not `id`. Frontend used `editItem.id` which was `undefined`.
- **Fix:** Return both `id` and `menu_item_id` (same value) from menu endpoint for backward compatibility.
- **File:** `backend/src/routes/restaurant.routes.ts`, `apps/mobile-react/src/api.ts`
- **Commit:** `2eca367`

#### BUG: Missing `bill_extra_note` column for dine-in send-bill
- **Symptom:** Restaurant's "Send Bill" with an extra note crashes — column does not exist.
- **Fix:** Added migration `010_bill_extra_note.up.sql` — `ALTER TABLE orders ADD COLUMN bill_extra_note TEXT`.
- **File:** `database/migrations/010_bill_extra_note.up.sql`
- **Commit:** `3e69dd7`

#### BUG: Serve-notification falsely claimed customer was "charged"
- **Symptom:** Push notification said "You've been charged" when Instant Table order was served, even if no payment was taken.
- **Fix:** Removed "charged" language from serve push notification copy.
- **File:** `backend/src/routes/restaurant.routes.ts`
- **Commit:** `3e69dd7`

#### BUG: Paytm payment auth failing
- **Symptom:** Paytm payment initiation returns 401/403.
- **Root cause:** Paytm auth header was malformed.
- **Fix:** Corrected auth header construction in `payment.service.ts`.
- **File:** `backend/src/services/payment.service.ts`, `backend/src/routes/payment.routes.ts`
- **Commit:** `736e3cf`

#### BUG: Restaurant open/close toggle not persisting
- **Symptom:** Restaurant owner toggles "Open/Closed" — it flips back on next load.
- **Fix:** Wired the toggle to the correct `PATCH /restaurants/:id` endpoint with `is_open` field.
- **File:** `apps/mobile-react/src/screens/restaurant/ProfileScreen.tsx`
- **Commit:** `736e3cf`

#### BUG: Realtime crons not running in production
- **Symptom:** No-show forfeit and auto-cancel timers never fire in production.
- **Root cause:** Cron `setInterval` calls were inside a dev-only conditional.
- **Fix:** Moved crons outside of the dev guard so they run in all environments.
- **File:** `backend/src/server.ts`
- **Commit:** `736e3cf`

#### BUG: Driver gate not blocking unverified drivers from accepting orders
- **Symptom:** Drivers with pending/rejected onboarding could accept delivery orders.
- **Fix:** Added `is_approved` check in driver order-accept endpoint.
- **File:** `apps/mobile-react/src/screens/driver/OrdersScreen.tsx`
- **Commit:** `736e3cf`

---

### PUSH NOTIFICATIONS

#### BUG: All push notifications silently failing
- **Symptom:** No push notifications received on any device despite backend sending them.
- **Root cause:** Apps register `ExponentPushToken[...]` (Expo tokens) but backend was using Firebase FCM API which requires raw FCM device tokens — incompatible formats.
- **Fix:** Replaced Firebase FCM calls in `push.service.ts` with Expo's HTTP Push API (`https://exp.host/--/api/v2/push/send`) which natively accepts Expo tokens.
- **File:** `backend/src/services/push.service.ts`
- **Commit:** `5917658`

#### BUG: Push tokens not registering (blank token in DB)
- **Symptom:** `device_tokens` table empty; `ExponentPushToken` never stored.
- **Root cause:** `Constants.expoConfig.extra.eas.projectId` was undefined — token registration requires a valid EAS project ID.
- **Fix:** Added `projectId` to `app.json` extra config for both apps. Added `expo-notifications` plugin to customer `app.json`.
- **File:** `apps/mobile-customer/app.json`, `apps/mobile-react/app.json`
- **Commit:** `d7a6f93`

#### BUG: Android notification channel not set up — silent on Android
- **Symptom:** Notifications delivered on iOS, silent on Android.
- **Root cause:** Android requires explicit notification channel creation before any notification is shown.
- **Fix:** Added `Notifications.setNotificationChannelAsync('default', {...})` in `App.tsx` and `AuthContext.tsx` for both apps.
- **File:** `apps/mobile-customer/App.tsx`, `apps/mobile-react/App.tsx`
- **Commit:** `2d15b17`

---

### MOBILE — CUSTOMER APP (OG)

#### BUG: Progress bar shows "Preparing" instead of "Accepted" after restaurant accepts
- **Symptom:** Customer order detail shows wrong step immediately after restaurant acceptance.
- **Root cause:** `accepted` status was mapped to step index 2 (Preparing) instead of step 1 (Accepted).
- **Fix:** Corrected status→step mapping: `accepted` → step 1, `on_the_way` stays step 1 (restaurant hasn't started prep yet).
- **File:** `apps/mobile-customer/src/screens/customer/OrderDetailScreen.tsx`
- **Commit:** `49dd3b3`

#### BUG: ETA, map, and estimated time shown for Instant Table orders
- **Symptom:** In-restaurant Instant Table orders showed delivery ETA and Google Maps tracking panel — irrelevant and confusing.
- **Fix:** Wrapped ETA/map panels with `order.order_type !== 'quick_dine_in'` guard.
- **File:** `apps/mobile-customer/src/screens/customer/OrderDetailScreen.tsx`
- **Commit:** `b8dddcc`

#### BUG: Cart bar not accessible from HomeScreen
- **Symptom:** Customer adds items to cart but CartBar doesn't appear — can't check out.
- **Fix:** Added `CartBar` component to `HomeScreen` tab so it's visible regardless of active tab.
- **File:** `apps/mobile-customer/src/screens/customer/HomeScreen.tsx`  
- **Commit:** `ecd8a79`

#### BUG: No confirmation when switching restaurants with items in cart
- **Symptom:** Tapping a different restaurant silently clears the existing cart.
- **Fix:** Added `Alert.alert` confirmation: "You have items from [RestaurantA]. Start a new cart from [RestaurantB]?" with Cancel / Start New Cart options.
- **File:** `apps/mobile-customer/src/screens/customer/HomeScreen.tsx`
- **Commit:** `5136e43`

#### BUG: Delivery CheckoutScreen showed "Cash on Pickup" option
- **Symptom:** Delivery orders showed a payment option labelled "Cash on Pickup" — wrong for delivery.
- **Fix:** Conditionally render cash option only for `pickup` order type.
- **File:** `apps/mobile-customer/src/screens/customer/CheckoutScreen.tsx`
- **Commit:** `54b39f2`

#### BUG: Veg dot shows red for `is_veg=null` items
- **Symptom:** Items without a veg flag show a red non-veg dot instead of neutral grey.
- **Fix:** `is_veg === null` → grey/neutral dot; `is_veg === true` → green; `is_veg === false` → red.
- **File:** `apps/mobile-customer/src/screens/customer/RestaurantDetailScreen.tsx`
- **Commit:** `c45fe8d`

#### BUG: No order confirmation screen after checkout
- **Symptom:** After payment, customer is taken directly to order detail with no celebratory confirmation.
- **Fix:** Added full-screen confirmation overlay in `CheckoutScreen` that auto-navigates to OrderDetail after 2.5s.
- **File:** `apps/mobile-customer/src/screens/customer/CheckoutScreen.tsx`
- **Commit:** `c45fe8d`

#### BUG: Order screens don't auto-refresh
- **Symptom:** Customer/driver order screens show stale data unless manually pulled to refresh.
- **Fix:** Added `useFocusEffect` + `setInterval(15000)` polling on all order screens.
- **File:** `apps/mobile-customer/src/screens/customer/OrdersScreen.tsx`, `TrackExploreScreen.tsx`
- **Commit:** `0190f10`

---

### MOBILE — KREW APP (Restaurant / Driver)

#### BUG: Restaurant shows Accept/Decline for pickup orders already in `on_the_way`
- **Symptom:** After customer pays deposit and taps "I'm on my way", restaurant saw Accept/Decline buttons again — the order had already been accepted.
- **Fix:** For `on_the_way` state, replaced action buttons with an amber info strip: "Customer is on the way, deposit paid" and showed "Start Preparing" only.
- **File:** `apps/mobile-react/src/screens/restaurant/OrdersScreen.tsx`
- **Commit:** `001e948`

#### BUG: Update ETA button visible on pickup orders
- **Symptom:** Update ETA option appeared on pickup order cards — only meaningful for delivery.
- **Fix:** Hidden `UpdateETA` button when `order.order_type === 'pickup'`.
- **File:** `apps/mobile-react/src/screens/restaurant/OrdersScreen.tsx`
- **Commit:** `4ff0088`

#### BUG: Restaurant vibration alert not firing for new orders
- **Symptom:** New orders arrive (polling detects them) but no vibration alert on restaurant device.
- **Fix:** Added `Vibration.vibrate([0, 500, 200, 500])` when polling detects net-new action-needed orders.
- **File:** `apps/mobile-react/src/screens/restaurant/OrdersScreen.tsx`
- **Commit:** `c45fe8d`

#### BUG: Driver active order filter missed `ready` state
- **Symptom:** Order moves to `ready` (restaurant done preparing) but disappears from driver's active order view.
- **Root cause:** `activeOrder` filter only included `accepted` — missed `ready`.
- **Fix:** Added `ready` to active order states. Show "Picked Up" button for both `accepted` and `ready`.
- **File:** `apps/mobile-react/src/screens/driver/OrdersScreen.tsx`
- **Commit:** `e7f18a0`

---

### SECURITY FIXES

#### All 8 critical/high vulnerabilities (pre-pilot)
- **Issues fixed:**
  1. OTP brute force — added rate limiting (5 attempts per phone per 15 min)
  2. JWT secret hardcoded fallback `'secret'` — enforced env var, throw on missing
  3. Missing auth on restaurant management endpoints — added `requireRole('restaurant')`
  4. SQL injection via unsanitised `cuisine_type` param — parameterised query
  5. No OTP expiry enforcement — OTPs expire after 10 minutes
  6. CORS wildcard `*` — replaced with explicit allow-list
  7. Missing input validation on order creation — added Zod schema
  8. Unhandled promise rejections in payment callbacks — added try/catch + logging
- **File:** `backend/src/services/otp.service.ts`, `backend/src/auth.ts`, `backend/src/routes/auth.routes.ts`, `backend/src/routes/order.routes.ts`, `backend/src/routes/restaurant.routes.ts`
- **Commit:** `542d7ae`

---

### WEB APP (KREW Web)

#### BUG: TypeScript errors across all web-krew source files
- **Symptom:** `tsc` fails with `Cannot find name 'import'` and similar Vite-specific errors.
- **Root cause:** `tsconfig.json` was missing `"types": ["vite/client"]`.
- **Fix:** Added `"types": ["vite/client"]` to `compilerOptions` in `tsconfig.json`.
- **File:** `apps/web-krew/tsconfig.json`
- **Commit:** `8bab85a`

#### BUG: `Mark Ready` on web used wrong API call
- **Symptom:** Restaurant clicks "Mark Ready" on web — nothing happens, no state change.
- **Root cause:** Called `updateOrderPrep` (which sets `preparing`) instead of `updateOrderStatus` (which sets `ready`).
- **Fix:** Changed Mark Ready handler to call `updateOrderStatus(id, 'ready')`.
- **File:** `apps/web-krew/src/screens/restaurant/OrdersScreen.tsx`
- **Commit:** `7d28e0d`

#### BUG: CORS error when web-krew calls backend directly
- **Symptom:** API calls from web-krew browser fail with CORS policy error.
- **Root cause:** Web app was calling `https://api.amberkitchen.com` directly from browser, bypassing Vite proxy.
- **Fix:** Set `VITE_API_BASE_URL=''` (empty string) so all API calls go through the Vite dev proxy at `/api`.
- **File:** `apps/web-krew/src/config.ts`, `apps/web-krew/vite.config.ts`
- **Commit:** `7d8f355`

---

### INFRASTRUCTURE & CI

#### BUG: Backend import crash on startup (`config` not found)
- **Symptom:** Backend crashes immediately with `Cannot find module './config'`.
- **Fix:** Added missing `import config from '../config'` to `restaurant.routes.ts`.
- **File:** `backend/src/routes/restaurant.routes.ts`
- **Commit:** `8b2fb95`

#### BUG: Missing database columns causing runtime crashes
- **Symptom:** Various API endpoints crash with `column does not exist` errors.
- **Columns added:** `restaurants.is_active`, `restaurants.updated_at`, `restaurants.rejection_reason`
- **Fix:** Added migration with `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS ...`
- **Commit:** `f4e233f`

#### BUG: CI build failures
- **Symptom:** GitHub Actions CI fails on push to main.
- **Fixes applied:** Fixed TypeScript errors, added missing `package-lock.json`, corrected Azure service principal input names in deploy workflow.
- **Commits:** `1b04de3`, `9ad7877`

#### BUG: Android background location permission missing for driver tracking
- **Symptom:** Driver location tracking stops when KREW app goes to background on Android.
- **Fix:** Added `ACCESS_BACKGROUND_LOCATION` to `app.json` Android permissions array.
- **File:** `apps/mobile-react/app.json`
- **Commit:** `2d15b17`

#### BUG: Expo Go SDK version mismatch crashes app on device
- **Symptom:** App crashes immediately on physical device running Expo Go.
- **Root cause:** `react-native-screens` and `react-native-safe-area-context` versions incompatible with Expo SDK 54.
- **Fix:** Downgraded both packages to versions pinned by Expo SDK 54 compatibility table.
- **Commit:** `9092977`

---

## STANDARD DEBUGGING FLOW

When no known fix matches, follow this sequence:

### 1. Reproduce
```bash
# Check recent changes on this branch
git log --oneline -10
git diff HEAD~1
```

### 2. Backend errors
```bash
# Check TypeScript compilation
cd backend && npx tsc --noEmit

# Look for the error in routes
grep -rn "error\|throw\|catch" backend/src/routes/ | grep -v "node_modules"
```

### 3. Mobile crashes
- Check Metro bundler output for red-box errors
- Look for `undefined is not an object` → likely missing null check on API response
- Look for `Cannot read property X of undefined` → API shape mismatch

### 4. API shape mismatches
```bash
# Check what the backend returns vs what frontend expects
grep -rn "res.json\|res.status" backend/src/routes/<relevant>.routes.ts
grep -rn "api\." apps/mobile-customer/src/api.ts
```

### 5. Database issues
```bash
# Run pending migrations
npm run db:migrate

# Check schema
grep -n "CREATE TABLE\|ALTER TABLE\|ADD COLUMN" database/migrations/*.sql
```

### 6. Push notification not working
- Confirm `ExponentPushToken` (not FCM token) in `device_tokens` table
- Confirm `push.service.ts` is using Expo HTTP API, not Firebase
- Check Android channel is created in `App.tsx`

### 7. Auth issues
- Confirm JWT has correct role: decode with `jwt.io`
- Check `requireRole` middleware on the failing endpoint
- Verify `upsertUser` is not overwriting role

---

## KNOWN PATTERNS TO WATCH

| Pattern | Symptom | Quick Fix |
|---------|---------|-----------|
| `ON CONFLICT DO NOTHING` on earnings | Silent data loss on first record | Change to `DO UPDATE` |
| `Keyboard.dismiss()` before focus | iOS TextInput not typeable | Use `inputRef.blur()` instead |
| Enum comparison in PostgreSQL | `operator does not exist` | Add `::text` cast |
| Expo push tokens with FCM | 100% push failure | Use Expo HTTP API, not FCM |
| `autoFocus` on conditional render | Input not focused | Use `useFocusEffect` or `InteractionManager` |
| Missing `requiresName` guard | Name step on every login | Check `if (!user.name)` before setting flag |
| Polling without `useFocusEffect` | Stale data on screen | Add interval inside `useFocusEffect` |
| `COALESCE` missing on name | Null customer name | `COALESCE(name, first_name || ' ' || last_name, 'Customer')` |
