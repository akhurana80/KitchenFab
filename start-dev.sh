#!/bin/bash
# AmberKitchen dev startup — backend + ops app + customer app
set -e

ROOT="$(cd "$(dirname "$0")" && pwd)"
BACKEND="$ROOT/backend"
OPS="$ROOT/apps/mobile-react"
CUSTOMER="$ROOT/apps/mobile-customer"

# ── Cleanup ────────────────────────────────────────────────────────────────
echo "→ Stopping old processes..."
pkill -f "expo start" 2>/dev/null || true
pkill -f "ngrok start" 2>/dev/null || true
sleep 2
lsof -ti :8080 | xargs kill -9 2>/dev/null || true
lsof -ti :8081 | xargs kill -9 2>/dev/null || true
lsof -ti :8085 | xargs kill -9 2>/dev/null || true
sleep 1

# ── Backend ────────────────────────────────────────────────────────────────
echo "→ Starting backend..."
cd "$BACKEND"
nohup npm run dev > /tmp/backend.log 2>&1 &
BACKEND_PID=$!

until curl -sf http://localhost:8080/health > /dev/null 2>&1; do sleep 1; done
echo "   ✓ Backend up (pid $BACKEND_PID)"

# ── Ops app (MyKitchenOps) ─────────────────────────────────────────────────
echo "→ Starting ops app (port 8085)..."
cd "$OPS"
nohup npx expo start --port 8085 --tunnel --clear > /tmp/ops-expo.log 2>&1 &
OPS_PID=$!

until grep -q "Tunnel ready" /tmp/ops-expo.log 2>/dev/null; do sleep 2; done
OPS_URL=$(curl -sf http://localhost:8085 2>/dev/null | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('extra',{}).get('expoClient',{}).get('hostUri',''))" 2>/dev/null)
echo "   ✓ Ops app up (pid $OPS_PID)"

# ── Customer app (AmberKitchen) ────────────────────────────────────────────
echo "→ Starting customer app (port 8081)..."
cd "$CUSTOMER"
nohup npx expo start --port 8081 --tunnel --clear > /tmp/customer-expo.log 2>&1 &
CUSTOMER_PID=$!

until grep -q "Tunnel ready" /tmp/customer-expo.log 2>/dev/null; do sleep 2; done
CUSTOMER_URL=$(curl -sf http://localhost:8081 2>/dev/null | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('extra',{}).get('expoClient',{}).get('hostUri',''))" 2>/dev/null)
echo "   ✓ Customer app up (pid $CUSTOMER_PID)"

# ── Summary ────────────────────────────────────────────────────────────────
echo ""
echo "════════════════════════════════════════════"
echo "  AmberKitchen Dev Services"
echo "════════════════════════════════════════════"
echo ""
echo "  Backend:      http://localhost:8080"
echo "  Tunnel:       $(grep EXPO_PUBLIC_API_BASE_URL "$ROOT/apps/mobile-react/.env" | cut -d= -f2)"
echo ""
echo "  Ops App:      exp://$OPS_URL"
echo "  Customer App: exp://$CUSTOMER_URL"
echo ""
echo "  Ops QR:"
node -e "require('qrcode-terminal').generate('exp://$OPS_URL', {small:true})"
echo ""
echo "  Customer QR:"
node -e "require('qrcode-terminal').generate('exp://$CUSTOMER_URL', {small:true})"
echo ""
echo "  Demo accounts:"
echo "    Restaurant  9999000002"
echo "    Driver      9999000003"
echo "    Admin       9999000004"
echo "    Customer    9999000001"
echo ""
echo "  Logs:"
echo "    Backend:  tail -f /tmp/backend.log"
echo "    Ops:      tail -f /tmp/ops-expo.log"
echo "    Customer: tail -f /tmp/customer-expo.log"
echo "════════════════════════════════════════════"
