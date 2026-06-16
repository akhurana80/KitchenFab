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
TLOG=/tmp/kf-backend-tunnel.log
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
pkill -f "cloudflared tunnel --url http://localhost:$BACKEND_PORT" 2>/dev/null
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

# ── 4. Public tunnel for the backend ────────────────────────────────────────
say "Opening Cloudflare tunnel for the backend"
nohup cloudflared tunnel --url "http://localhost:$BACKEND_PORT" >"$TLOG" 2>&1 &
API=""
for i in $(seq 1 30); do
  API=$(grep -oE "https://[a-z0-9-]+\.trycloudflare\.com" "$TLOG" 2>/dev/null | head -1)
  [ -n "$API" ] && break
  sleep 2
done
[ -z "$API" ] && { echo "  ERROR: tunnel URL not found — see $TLOG"; exit 1; }
echo "  API: $API"

# ── 5. Expo apps in tunnel mode ─────────────────────────────────────────────
start_expo() {
  local dir="$1" port="$2" log="$3"
  ( cd "$ROOT/apps/$dir" && \
    EXPO_PUBLIC_API_BASE_URL="$API" EXPO_PUBLIC_SOCKET_URL="$API" \
    nohup npx expo start --tunnel --port "$port" >"$log" 2>&1 & )
}
say "Starting OG (customer) Expo on $OG_PORT"
start_expo mobile-customer "$OG_PORT" "$OGLOG"
say "Starting KREW (driver/restaurant) Expo on $KREW_PORT"
start_expo mobile-react "$KREW_PORT" "$KREWLOG"

# wait for both tunnels to report ready
for log in "$OGLOG" "$KREWLOG"; do
  for i in $(seq 1 40); do
    grep -qi "Tunnel ready" "$log" 2>/dev/null && break
    grep -qiE "error|PluginError|must be set" "$log" 2>/dev/null && { echo "  ERROR in $log:"; tail -8 "$log"; break; }
    sleep 3
  done
done

# ── 6. QR codes ─────────────────────────────────────────────────────────────
host_uri() { curl -s -m6 -H "expo-platform: ios" "http://localhost:$1" | grep -oE '"hostUri":"[^"]+"' | head -1 | cut -d'"' -f4; }
OG_HOST=$(host_uri "$OG_PORT")
KREW_HOST=$(host_uri "$KREW_PORT")

say "OG (customer)  ->  exp://$OG_HOST"
[ -n "$OG_HOST" ] && npx --yes qrcode-terminal "exp://$OG_HOST"
say "KREW (driver/restaurant)  ->  exp://$KREW_HOST"
[ -n "$KREW_HOST" ] && npx --yes qrcode-terminal "exp://$KREW_HOST"

# ── Summary ─────────────────────────────────────────────────────────────────
say "All up for ${HOURS}h"
cat <<EOF
  Backend (local) : http://localhost:$BACKEND_PORT
  Backend (public): $API
  OG   QR  : exp://$OG_HOST
  KREW QR  : exp://$KREW_HOST
  Logs     : $BLOG  $TLOG  $OGLOG  $KREWLOG

  REMINDER: friends can only log in if their numbers are in PILOT_OTP_PHONES
  in backend/.env (10-digit, no +91, comma-separated). Backend auto-reloads.

  Re-show a QR later:  npx qrcode-terminal "exp://\$(curl -s -H 'expo-platform: ios' localhost:$OG_PORT | grep -oE '"hostUri":"[^"]+"' | cut -d'"' -f4)"
EOF
