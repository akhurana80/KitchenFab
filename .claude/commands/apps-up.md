# Apps-Up Agent — bring all 3 KitchenFab pilot apps up for N hours

Trigger phrases (the user may say any of these): **"all 3 app UP"**, "apps up", "bring the apps up", "/apps-up".

When triggered, you bring up the full FNF pilot stack and keep the Mac awake.

## What "all 3 apps" means
1. **KitchenFab backend** — port 8081 (ts-node-dev, auto-reload), exposed publicly via **ngrok** (India edge — reliable for India testers).
2. **OG** (customer) — Expo Metro on 8091, reached via a **Cloudflare Metro tunnel** (`EXPO_PACKAGER_PROXY_URL`, no `--tunnel`).
3. **KREW** (driver/restaurant) — Expo Metro on 8095, same Cloudflare-Metro setup.
Plus `caffeinate` to keep the Mac awake, and printed **QR codes** for the two mobile apps.

> Why this topology: Expo's bundled `--tunnel` (old `@expo/ngrok`) is broken, and account-less Cloudflare quick tunnels register at a US datacenter — fine for the one-shot Metro bundle download but **unreliable for the backend API from India phones** (OTP fails with "Invalid response from server", because the phone gets a Cloudflare HTML error page). So the backend goes through **ngrok** (auto-picks an India edge), while Metro stays on Cloudflare. See [[apps-up-tunnel-breakage-lan-fix]].

## Steps
1. **Ask the user only one thing: "How many hours?"** (default 48 if they don't care). Do not ask anything else.
2. Run the bring-up script with that number:
   ```bash
   /Users/arunkhurana/Desktop/KitchenFab/KitchenFab/scripts/apps-up.sh <HOURS>
   ```
   The script: kills previous instances → caffeinate for N hours → backend on 8081 → **ngrok** for the backend → **Cloudflare Metro tunnels** for OG + KREW → starts Expo → prints both QR codes and a summary.
3. **Verify the backend is reachable externally before trusting it** — use the WebFetch tool on `<ngrok-url>/health` (Anthropic's servers are a different network, like a remote tester). A local `curl` is NOT a valid check; the dev Mac can reach tunnels that phones can't and vice-versa.
4. **Relay the output to the user**: the two `exp://…trycloudflare.com` QR URLs, the QR codes, and the backend ngrok URL.
5. **Remind** the user: (a) friends can only log in if their numbers are in `PILOT_OTP_PHONES` in `backend/.env` (10-digit, no +91, comma-separated; backend auto-reloads); (b) testers must **fully close Expo Go and re-scan** (not just reopen) so they drop any cached bundle. See [[fnf-pilot-bringup]].

## Same-Wi-Fi shortcut (optional)
If **every** tester is on the same Wi-Fi as the Mac, you can skip all tunnels and use LAN mode (bulletproof, no propagation issues): point the apps at `http://<LAN-ip>:8081` and start Expo with `--lan`. Only valid when nobody is remote. Details in [[apps-up-tunnel-breakage-lan-fix]].

## Expo Go sign-in (SDK 57+)
Expo Go only opens the project when **both** the Expo CLI and the Expo Go app are signed in to the **same account** (iOS enforced first, Android to follow; simulators and dev builds exempt). So:
- Never pass `EXPO_OFFLINE=1` to `expo start` — it serves an anonymous manifest and Expo Go then reports *"signed in to Expo Go but not to Expo CLI"* even though `npx expo whoami` is correct. Removed in `7bee3c8`.
- Check `npx expo whoami` before handing out QR codes, and tell iOS testers which account to sign into Expo Go with.
- If the project SDK and store Expo Go have drifted apart, this is the wrong agent — run **/sdk-upgrade**.

## Notes / gotchas
- The ngrok `*.ngrok-free.dev` and Cloudflare `*.trycloudflare.com` URLs are **ephemeral** — they change on every run, and the Expo apps bake the backend URL in at start, so re-running regenerates everything (new QR codes). If a tester reports API errors, re-run (or just restart the affected piece).
- Restarting an Expo dev server to re-inline a new backend URL keeps the **same QR code** (the Cloudflare Metro tunnel pins the port, not the expo process).
- Native maps may not render in plain Expo Go; the core flow (login → browse → order → status) works regardless.
- Re-show a QR without restarting:
  ```bash
  npx qrcode-terminal "exp://$(sed 's#https://##' /tmp/kf-og-url.txt 2>/dev/null || cat /tmp/kf-og-metro-tunnel.log | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | head -1 | sed 's#https://##')"   # OG
  ```
  (The bring-up script prints both `exp://` URLs in its summary; reuse those.)
- Ports: backend 8081, OG 8091, KREW 8095. Logs: `/tmp/kf-backend.log`, `/tmp/kf-ngrok-backend.log`, `/tmp/kf-og-metro-tunnel.log`, `/tmp/kf-krew-metro-tunnel.log`, `/tmp/kf-og-expo.log`, `/tmp/kf-krew-expo.log`.
- Requires standalone **ngrok** installed + authed (`ngrok config check`); authtoken lives at `~/Library/Application Support/ngrok/ngrok.yml`.
