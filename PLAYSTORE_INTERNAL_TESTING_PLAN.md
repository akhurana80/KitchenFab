# Play Store Internal Testing — Gap List & Step-by-Step Plan

Scope: get the **OG (customer)** app into Google Play **Internal Testing** track, on **cash payments**,
backend still on the Mac + Cloudflare/ngrok tunnel (per current FNF setup). KREW (driver/restaurant)
is Expo-Go-only for now — no store listing needed for it yet since KREW distributes to your own
driver/restaurant staff, not the public.

This is a smaller bar than the full public go-live in `KitchenFab_GoLive_Cost_Plan.pdf` — no DLT SMS,
no Razorpay, no VPS required yet. Revisit that plan before wider/public rollout.

---

## 1. What's missing today (audited from the repo)

| Area | Current state | Needed for Internal Testing |
|---|---|---|
| **OTP delivery** | No `RESEND_API_KEY` set — email OTP silently logs to console instead of sending. Phone OTP only works for numbers in `PILOT_OTP_PHONES`. | Set `RESEND_API_KEY` (chosen: email-OTP path only) so any tester gets a real email. |
| **App icon / splash** | OG has **no `assets/` folder at all** — app.json references no icon/splash, so it ships with Expo's default gray icon. | Add branded icon (1024×1024) + adaptive icon + splash. Play Store review and the tester's home screen both show this. |
| **EAS build config** | No `eas.json` in either app. EAS project IDs exist (OG: `69661e6e-…`, KREW: `42f7aaf6-…`), CLI is installed and logged in as `arunkhurana0629`. | Create `eas.json` with a `preview`/`internal` build profile (APK or internal-track AAB). |
| **Android package identity** | `com.amberkitchen.customer` already set, looks final. | Confirm this is the package name you want permanently — cannot be changed after first Play Console upload. |
| **App signing** | No keystore configured yet. | Let EAS manage signing (recommended) or generate/upload your own keystore. |
| **Google Play Console account** | Not created. | One-time $25 registration + identity verification (see accounts list below). |
| **Privacy Policy page** | Does not exist. Play Console requires a public URL even for Internal Testing. | Write a short privacy policy, host it (GitHub Pages / simple static page is fine), link it in Play Console. |
| **Data Safety form** | Not started. | Declare what OG collects: phone/email, location (delivery), photos (profile pic), etc. Required before any release, including internal. |
| **Content rating questionnaire** | Not started. | Required before publishing, even internal track. Quick questionnaire in Play Console. |
| **Backend availability** | Mac + Cloudflare/ngrok tunnel, restarts every 48h via `apps-up.sh`. | Per your call: keep as-is for this round. **Practical consequence:** the built APK's backend URL must point at whatever the tunnel is *at build time* — you'll need to rebuild (or re-point via `EXPO_PUBLIC_API_URL`) each time the tunnel restarts, unless you fix a stable ngrok reserved domain (~$0, or a small ngrok paid tier for a persistent subdomain). |
| **Google Maps Android key** | `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY` env-gated in `app.config.js` but nothing set — Android maps will fail to render without it. | Create a Google Cloud API key, restrict to package `com.amberkitchen.customer` + Maps SDK for Android, set the env var before building. |
| **Version/build numbers** | `app.json` version `1.0.0`, no `android.versionCode` set. | Add `versionCode: 1` (must increment on every future upload). |

Everything else — backend logic, payments-on-cash, the OTP/guest/invoice/veg-mode features, the
tip/packaging/bestsellers work — is already functionally ready for testers.

---

## 2. Accounts & subscriptions needed

| # | Account | Cost | Why |
|---|---|---|---|
| 1 | **Google Play Console (Developer account)** | **$25 one-time** | Required to publish anything, including Internal Testing. Needs identity verification (government ID + org/individual details) — Google has been taking a few days to a couple weeks to verify new accounts in 2026, so start this **first**. |
| 2 | **Resend** (email delivery) | Free tier (3,000 emails/mo, 100/day) is enough for internal testing | Already integrated in code — just needs an API key. |
| 3 | **Google Cloud Platform** (for Maps SDK Android key) | Free — Maps SDK for Android has no cost at this call volume, just needs a project + billing account attached (Google requires a card on file even for free-tier use) | Needed for the map to render on Android at all. |
| 4 | A place to host a static **Privacy Policy** page | Free (GitHub Pages, Cloudflare Pages, or even a Google Doc set to "anyone with link") | Play Console requires a public URL. |
| 5 | (Optional, recommended) **Sentry** free tier | Free | Crash visibility once real testers (not just you) are using the build — you'll otherwise be blind to their crashes. |
| 6 | (Optional) reserved **ngrok** static domain | Free static domain is available on ngrok's free plan (one static domain per account) | Stops the backend's public URL from changing every restart, so you don't have to rebuild the app just because the tunnel rotated. Strongly recommended given the 48h-restart pattern. |

You do **not** need for this phase: Apple Developer account (Android-only ask), Razorpay/payment
gateway (staying cash), MSG91/SMS DLT registration (email-OTP only), a VPS/hosting account (staying
on the Mac).

---

## 3. Step-by-step plan

### Step 1 — Accounts (do this first, longest lead time)
1. Register the **Google Play Console** developer account ($25) under whichever entity (personal or
   company) you want on the store listing permanently — this can't be trivially changed later.
   Submit identity verification immediately; it can take days.
2. Sign up for **Resend**, verify a sending domain (or use their shared test domain for now), get an
   API key.
3. Create a **Google Cloud** project, enable "Maps SDK for Android", create an API key, restrict it to
   package `com.amberkitchen.customer` + that API only.
4. Stand up a free **Sentry** project (optional but recommended) for OG.
5. Reserve a free static **ngrok** domain for the backend tunnel (optional but recommended).

### Step 2 — Backend config
1. Add to `backend/.env`:
   - `RESEND_API_KEY=<your key>`
   - `EMAIL_FROM=<something like> OG <onboarding@yourdomain or resend test domain>`
2. Restart the backend (or let `ts-node-dev` auto-reload) and send a real test email-OTP to confirm
   delivery (not just console log).
3. If using the reserved ngrok domain, update `apps-up.sh` (or however you launch the tunnel) to bind
   to it so the public URL stops changing.

### Step 3 — App branding & config (OG)
1. Design/obtain a 1024×1024 app icon (and a simple splash background). Create `apps/mobile-customer/assets/` with `icon.png`, `adaptive-icon.png`, `splash.png`.
2. Wire them into `app.json` (`icon`, `android.adaptiveIcon`, `splash` keys) — mirror the pattern
   already used in KREW's `app.json`.
3. Add `"android": { "versionCode": 1, ... }` to `app.json`.
4. Set `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY` in the build environment (EAS secret, see Step 4).
5. Set `EXPO_PUBLIC_API_URL` (or whatever the app's API base env var is named — confirm in
   `apps/mobile-customer/src/api.ts`) to the current backend tunnel URL (or the reserved ngrok domain).

### Step 4 — EAS build setup
1. `cd apps/mobile-customer && eas build:configure` to generate `eas.json` (you're already logged in
   as `arunkhurana0629`).
2. Add a `preview` (or `internal`) profile building an **AAB** (Play Store requires AAB, not APK, for
   Console uploads — APK is fine only for direct sideload testing).
3. Push secrets (`EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY`, `EXPO_PUBLIC_API_URL`) via
   `eas secret:create` or an `.env` referenced by `eas.json`'s `env` block.
4. Let EAS manage the Android signing keystore (default, recommended) — it stores it for you, so you
   never risk losing it.
5. Run `eas build --platform android --profile preview` and wait for the AAB.

### Step 5 — Play Console listing
1. Create the app entry in Play Console.
2. Complete the **Content rating questionnaire**.
3. Complete the **Data Safety** form (declare: phone number, email, location, photos — matches what
   OG's Profile/Checkout/location permissions actually collect).
4. Add the **Privacy Policy** URL.
5. Fill minimum store listing fields (short/full description, at least 2 screenshots, feature graphic) —
   Play requires these even for Internal Testing, though the bar is much lower than production listing
   polish.
6. Under **Testing → Internal testing**, create a release, upload the AAB from Step 4.
7. Add tester emails (Google account emails, not phone numbers) to the internal testing list — this is
   separate from `PILOT_OTP_PHONES`, which only gates *login inside the app*, not who can install it.
8. Publish the internal release, share the opt-in link with testers.

### Step 6 — Verify end-to-end before handing off to testers
1. Install from the Play Store internal-testing opt-in link yourself on a real device (not Expo Go —
   this is the actual production-shaped build).
2. Confirm: app icon shows correctly, maps render, email OTP arrives and logs in, a full order can be
   placed on cash through to checkout confirmation.
3. Only then send the opt-in link to friends/testers.

### Ongoing while backend stays on the Mac+tunnel
- Every time `apps-up.sh` restarts the tunnel (48h cycle or manual restart), the built app's baked-in
  `EXPO_PUBLIC_API_URL` goes stale **unless** you're on the reserved ngrok static domain from Step 1.
  Without that, you'll need a new EAS build (or an OTA update via `eas update`, faster) each time the
  tunnel URL changes.
- `eas update` (over-the-air JS update, no new store review) is the fast path for pointing the app at a
  new tunnel URL without a full rebuild — worth wiring once EAS is set up in Step 4.

---

## 4. Summary of what to buy/create right now

- [ ] Google Play Console — $25 (start today, verification takes longest)
- [ ] Resend account — free, get API key
- [ ] Google Cloud project + Maps SDK Android key — free
- [ ] Sentry (optional) — free
- [ ] Reserved ngrok static domain (optional but recommended) — free tier
- [ ] App icon/splash assets — design asset, not an account
