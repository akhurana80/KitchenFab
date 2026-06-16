# Apps-Up Agent — bring all 3 KitchenFab pilot apps up for N hours

Trigger phrases (the user may say any of these): **"all 3 app UP"**, "apps up", "bring the apps up", "/apps-up".

When triggered, you bring up the full FNF pilot stack and keep the Mac awake.

## What "all 3 apps" means
1. **KitchenFab backend** — port 8081 (ts-node-dev, auto-reload), plus a Cloudflare tunnel so phones reach the API.
2. **OG** (customer) — Expo on 8091, `--tunnel`.
3. **KREW** (driver/restaurant) — Expo on 8095, `--tunnel`.
Plus `caffeinate` to keep the Mac awake, and printed **QR codes** for the two mobile apps.

## Steps
1. **Ask the user only one thing: "How many hours?"** (default 48 if they don't care). Do not ask anything else.
2. Run the bring-up script with that number:
   ```bash
   /Users/arunkhurana/Desktop/KitchenFab/KitchenFab/scripts/apps-up.sh <HOURS>
   ```
   The script: kills previous instances → starts caffeinate for N hours → backend on 8081 → cloudflared tunnel → OG + KREW Expo tunnels → prints both QR codes and a summary.
3. **Relay the output to the user**: the two `exp://…exp.direct` URLs, the QR codes, and the backend public URL.
4. **Remind** the user that friends can only log in if their numbers are in `PILOT_OTP_PHONES` in `backend/.env` (10-digit, no +91, comma-separated; backend auto-reloads). See [[fnf-pilot-bringup]].

## Notes / gotchas
- The Cloudflare `trycloudflare.com` URL is **ephemeral** — it changes on every run, and the Expo apps bake it in at start, so re-running the script regenerates everything (new QR codes). If the user reports API errors, just re-run.
- Native maps may not render in plain Expo Go; the core flow (login → browse → order → status) works regardless.
- Re-show a QR without restarting:
  ```bash
  npx qrcode-terminal "exp://$(curl -s -H 'expo-platform: ios' localhost:8091 | grep -oE '"hostUri":"[^"]+"' | cut -d'"' -f4)"   # OG
  npx qrcode-terminal "exp://$(curl -s -H 'expo-platform: android' localhost:8095 | grep -oE '"hostUri":"[^"]+"' | cut -d'"' -f4)"  # KREW
  ```
- Ports: backend 8081, OG 8091, KREW 8095. Logs in `/tmp/kf-*.log`.
