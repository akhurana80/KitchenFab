# AmberKitchen React Native Customer App

The React Native (Expo) app in `apps/mobile-customer` is the production customer app for iPhone and Android.

## Customer Features

- Customer-only OTP and Google Sign-In
- Secure persistent auth via Expo SecureStore
- State management with a customer repository over the API service layer
- Per-screen loading/error/offline state with retry actions
- Proper customer screens: Home, Location selection, Restaurant listing, Restaurant details, Menu browsing, Cart, Checkout, Payment status, Order tracking, Order history, Profile, and Support
- Delhi/NCR and Ghaziabad restaurant search with cuisine, veg/non-veg, rating, distance, and price sorting
- Trending restaurants and customer offers
- Persistent same-restaurant cart with quantity controls, item modifiers, coupon application, taxes/fees, delivery fee, address selection, and final checkout review
- Checkout from real backend menu data with backend-authoritative pricing
- Stable checkout idempotency keys across poor-network retries
- Edit order before restaurant confirmation
- PhonePe, Paytm, and Razorpay payment method selection with deep-link return handling, pending/success/failure states, retry, and refund status display
- Live order tracking with authenticated Socket.IO subscription plus ETA polling fallback
- Driver marker updates with stale-location and delay handling
- Google Maps route display, external navigation, and route-summary fallback when location permission or map rendering fails
- Driver call button and tracking support request when assigned
- Cancel, refund, reorder, support, review, and push registration
- Offline, timeout, loading, and configuration error states

## Intentionally Not Exposed

This app does not expose admin, delivery partner, or restaurant tools. Those remain in the Angular web app and React Native all-role operations app (`apps/mobile-react`).

## Run

```bash
cd apps/mobile-customer
EXPO_PUBLIC_API_BASE_URL=https://your-azure-backend.example.com \
EXPO_PUBLIC_GOOGLE_MAPS_API_KEY=your-google-maps-key \
EXPO_PUBLIC_SERVICE_REGION_NAME="Ghaziabad" \
EXPO_PUBLIC_SERVICE_REGION_LAT=28.6692 \
EXPO_PUBLIC_SERVICE_REGION_LNG=77.4538 \
EXPO_PUBLIC_GOOGLE_SERVER_CLIENT_ID=your-web-oauth-client-id \
npm start
```

For Delhi/NCR builds, use:

```bash
cd apps/mobile-customer
EXPO_PUBLIC_API_BASE_URL=https://your-azure-backend.example.com \
EXPO_PUBLIC_GOOGLE_MAPS_API_KEY=your-google-maps-key \
EXPO_PUBLIC_SERVICE_REGION_NAME="Delhi NCR" \
EXPO_PUBLIC_SERVICE_REGION_LAT=28.6139 \
EXPO_PUBLIC_SERVICE_REGION_LNG=77.2090 \
EXPO_PUBLIC_GOOGLE_SERVER_CLIENT_ID=your-web-oauth-client-id \
npm start
```

For Android emulator, use `http://10.0.2.2:4000` for a local backend. For iOS simulator, use `http://localhost:4000`.

## Store Readiness

The repo contains a generated native iOS scaffold (`npm run mobile:prebuild`). Remaining manual release steps are provider and store setup: Android SDK/Play signing, full Xcode/CocoaPods/Apple signing, Firebase/APNs push credentials, Google OAuth clients, Google Maps keys, payment gateway production credentials on the Azure backend, and provider return URL registration for `amberkitchen://payment-callback`.
