#!/usr/bin/env bash
#
# apps-up.sh — Bring all KitchenFab pilot apps up for N hours and keep the Mac awake.
#
# Brings up, in order:
#   1) caffeinate            — keep the Mac awake for N hours (display/idle/disk/system)
#   2) KitchenFab backend    — port 8081 (ts-node-dev, auto-reload)
#   3) cloudflared tunnel    — public https URL for the backend so phones reach the API
#   4) OG (customer) Expo     — port 8091, --tunnel
#   5) KREW (driver/rest) Expo— port 8095, --tunnel
#   6) Prints scannable QR codes for both mobile apps (Expo Go)
#
# Usage:   scripts/apps-up.sh [HOURS]      (default 48)
# Example: scripts/apps-up.sh 24
#
# Re-running is safe: it kills the previous instances on these ports first.

set -uo pipefail

HOURS="${1:-48}"
SECS=$(( HOURS * 3600 ))

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND_PORT=8081
OG_PORT=8091
KREW_PORT=8095
BLOG=/tmp/kf-backend.log
NGLOG=/tmp/kf-ngrok-backend.log      # backend public URL via ngrok (India edge — reliable for India testers)
OG_TLOG=/tmp/kf-og-metro-tunnel.log  # OG Metro Cloudflare tunnel
KREW_TLOG=/tmp/kf-krew-metro-tunnel.log
OGLOG=/tmp/kf-og-expo.log
KREWLOG=/tmp/kf-krew-expo.log

say() { printf "\n\033[1;36m== %s\033[0m\n" "$*"; }

# ── 1. Clean previous ───────────────────────────────────────────────────────
say "Stopping any previous instances"
for p in 8080 $BACKEND_PORT 8082 8083 8090 $OG_PORT $KREW_PORT 5173 5174; do
  pids=$(lsof -nP -tiTCP:$p -sTCP:LISTEN 2>/dev/null)
  [ -n "$pids" ] && { echo "  port $p -> kill $pids"; kill $pids 2>/dev/null; }
done
pkill -f "expo start" 2>/dev/null
pkill -f "cloudflared tunnel" 2>/dev/null
pkill -f "ngrok http" 2>/dev/null
sleep 2

# ── 2. Keep the Mac awake ───────────────────────────────────────────────────
say "Keeping the Mac awake for ${HOURS}h"
pkill -x caffeinate 2>/dev/null
nohup caffeinate -dimsu -t "$SECS" >/dev/null 2>&1 &
echo "  caffeinate PID $! (${SECS}s)"

# ── 3. Backend on 8081 ──────────────────────────────────────────────────────
say "Starting KitchenFab backend on $BACKEND_PORT"
( cd "$ROOT/backend" && PORT=$BACKEND_PORT nohup npm run dev >"$BLOG" 2>&1 & )
for i in $(seq 1 25); do
  curl -sf -m3 "http://localhost:$BACKEND_PORT/health" >/dev/null 2>&1 && { echo "  backend: up"; break; }
  sleep 1
done

# ── 4. Public URL for the backend — ngrok ───────────────────────────────────
# NOTE: Expo's bundled --tunnel (old @expo/ngrok) is broken, and account-less
# Cloudflare quick tunnels register at a US datacenter → unreliable for India
# phones (OTP "Invalid response from server"). Standalone ngrok picks an India
# edge (agent runs on the India Mac) and is reliable. See apps-up-tunnel memory.
say "Opening ngrok tunnel for the backend"
nohup ngrok http "$BACKEND_PORT" --log "$NGLOG" --log-format json >/dev/null 2>&1 &
API=""
for i in $(seq 1 25); do
  API=$(curl -s -m4 http://localhost:4040/api/tunnels 2>/dev/null | grep -oE "https://[a-z0-9.-]+\.ngrok[a-z.-]*" | head -1)
  [ -n "$API" ] && break
  sleep 1
done
[ -z "$API" ] && { echo "  ERROR: ngrok URL not found — see $NGLOG (is ngrok installed + authed?)"; exit 1; }
echo "  API: $API"

# ── 5. Metro via Cloudflare tunnels + Expo (no --tunnel) ─────────────────────
# Each Metro server gets its own cloudflared tunnel; Expo advertises that host
# via EXPO_PACKAGER_PROXY_URL. Backend API/socket point at ngrok ($API).
#
# NOTE: EXPO_OFFLINE=1 was removed here (it used to skip a flaky version-check
# fetch). Expo Go for SDK 57 requires you to be signed in on BOTH ends — CLI and
# app, same account — and offline mode makes the dev server serve an anonymous,
# unauthenticated manifest. Expo Go then reports "you're signed in to Expo Go
# but not to Expo CLI" and refuses to open the project, even when `npx expo
# whoami` is correct. Keep the server online so the session is advertised.
# https://expo.dev/changelog/expo-go-57-login
metro_tunnel() { # port logfile  -> echoes https url
  local port="$1" log="$2" url=""
  : > "$log"
  nohup cloudflared tunnel --url "http://localhost:$port" >"$log" 2>&1 &
  for i in $(seq 1 30); do
    url=$(grep -oE "https://[a-z0-9-]+\.trycloudflare\.com" "$log" 2>/dev/null | head -1)
    [ -n "$url" ] && break; sleep 1
  done
  echo "$url"
}
start_expo() { # dir port proxyurl log
  local dir="$1" port="$2" proxy="$3" log="$4"
  ( cd "$ROOT/apps/$dir" && \
    EXPO_PUBLIC_API_BASE_URL="$API" EXPO_PUBLIC_SOCKET_URL="$API" \
    EXPO_PACKAGER_PROXY_URL="$proxy" \
    nohup npx expo start --port "$port" >"$log" 2>&1 & )
}
say "Opening Cloudflare Metro tunnels"
OG_PROXY=$(metro_tunnel "$OG_PORT" "$OG_TLOG");     echo "  OG metro:   $OG_PROXY"
KREW_PROXY=$(metro_tunnel "$KREW_PORT" "$KREW_TLOG"); echo "  KREW metro: $KREW_PROXY"
[ -z "$OG_PROXY" ] || [ -z "$KREW_PROXY" ] && { echo "  ERROR: metro tunnel URL not found"; exit 1; }

say "Starting OG (customer) Expo on $OG_PORT"
start_expo mobile-customer "$OG_PORT" "$OG_PROXY" "$OGLOG"
say "Starting KREW (driver/restaurant) Expo on $KREW_PORT"
start_expo mobile-react "$KREW_PORT" "$KREW_PROXY" "$KREWLOG"

# wait for both Metro servers to answer
for port in "$OG_PORT" "$KREW_PORT"; do
  for i in $(seq 1 40); do
    curl -s -m4 -H "expo-platform: ios" "http://localhost:$port" >/dev/null 2>&1 && break
    sleep 3
  done
done

# ── 6. QR codes ─────────────────────────────────────────────────────────────
# QR = the Cloudflare Metro host (Expo Go loads the bundle over https there).
OG_HOST=$(echo "$OG_PROXY" | sed 's#https://##')
KREW_HOST=$(echo "$KREW_PROXY" | sed 's#https://##')

say "OG (customer)  ->  exp://$OG_HOST"
[ -n "$OG_HOST" ] && npx --yes qrcode-terminal "exp://$OG_HOST"
say "KREW (driver/restaurant)  ->  exp://$KREW_HOST"
[ -n "$KREW_HOST" ] && npx --yes qrcode-terminal "exp://$KREW_HOST"

# ── Summary ─────────────────────────────────────────────────────────────────
say "All up for ${HOURS}h"
cat <<EOF
  Backend (local) : http://localhost:$BACKEND_PORT
  Backend (public): $API   (ngrok — India edge)
  OG   QR  : exp://$OG_HOST
  KREW QR  : exp://$KREW_HOST
  Logs     : $BLOG  $NGLOG  $OG_TLOG  $KREW_TLOG  $OGLOG  $KREWLOG

  REMINDER: friends can only log in if their numbers are in PILOT_OTP_PHONES
  in backend/.env (10-digit, no +91, comma-separated). Backend auto-reloads.
  Testers must FULLY close Expo Go and re-scan (not reopen) to drop cached bundles.

  Re-show a QR later:  npx qrcode-terminal "exp://$OG_HOST"   # OG
                       npx qrcode-terminal "exp://$KREW_HOST"  # KREW
EOF
