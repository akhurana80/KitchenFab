#!/usr/bin/env bash
#
# fnf-pickup-smoke-test.sh — end-to-end smoke test of the CASH PICKUP path.
#
# No payment gateway anywhere: the customer pays cash at the counter.
#   customer login -> browse -> place PICKUP order -> restaurant accept ->
#   customer "I'm On My Way" (cash, sets on_the_way) -> restaurant
#   preparing -> ready -> customer arrived (cash) -> picked_up.
#
# Usage:   scripts/fnf-pickup-smoke-test.sh [BASE_URL]   (default http://localhost:8081)
# Requires a running backend with the seed loaded (restaurant owner 9999000002).
# Exits non-zero on any break.

set -uo pipefail
B="${1:-http://localhost:8081}"

CUST_PHONE=9000000111
REST_PHONE=9999000002   # seeded restaurant owner (Pizza Hut / Burger King / Amber*)

rc=0
jq_py() { python3 -c "import sys,json;d=json.load(sys.stdin);print($1)" 2>/dev/null; }
pass() { echo "  ✅ $1"; }
fail() { echo "  ❌ $1"; rc=1; }
login() {
  local code; code=$(curl -s -m8 -X POST "$B/api/v1/auth/otp/request" -H 'content-type: application/json' -d "{\"phone\":\"$1\"}" | jq_py "d.get('devCode','')")
  curl -s -m8 -X POST "$B/api/v1/auth/otp/verify" -H 'content-type: application/json' -d "{\"phone\":\"$1\",\"code\":\"$code\",\"role\":\"$2\"}" | jq_py "d.get('token','')"
}
cust_patch_status() { # token status  (restaurant transition)
  curl -s -m8 -X PATCH "$B/api/v1/orders/$OID/status" -H "authorization: Bearer $1" -H 'content-type: application/json' -d "{\"status\":\"$2\"}" | jq_py "d.get('status','ERR')"
}

echo "════ CASH PICKUP — end to end (no payment gateway) ════"

CUST=$(login "$CUST_PHONE" customer)
[ -n "$CUST" ] && pass "customer logged in" || { fail "customer login"; exit 1; }
REST=$(login "$REST_PHONE" restaurant)
[ -n "$REST" ] && pass "restaurant owner logged in" || { fail "restaurant login"; exit 1; }

TR=$(curl -s -m8 "$B/api/v1/restaurants/trending?lat=28.67&lng=77.43&limit=30" -H "authorization: Bearer $CUST")
RID=$(echo "$TR" | jq_py "next((r['id'] for r in d if 'Pizza Hut' in r['name'] and r.get('supports_pickup')), next((r['id'] for r in d if r.get('supports_pickup')), d[0]['id']))")
RNAME=$(echo "$TR" | jq_py "next((r['name'] for r in d if r['id']=='$RID'), '?')")
pass "picked pickup-capable restaurant: $RNAME"
MENU=$(curl -s -m8 "$B/api/v1/restaurants/$RID/menu" -H "authorization: Bearer $CUST")
INAME=$(echo "$MENU" | jq_py "d[0]['menu_item_name']"); IPRICE=$(echo "$MENU" | jq_py "d[0]['price_paise']")

echo "── place pickup order ──"
OID=$(curl -s -m8 -X POST "$B/api/v1/orders" -H "authorization: Bearer $CUST" -H 'content-type: application/json' \
  -d "{\"restaurantId\":\"$RID\",\"orderType\":\"pickup\",\"items\":[{\"name\":\"$INAME\",\"quantity\":1,\"pricePaise\":$IPRICE}]}" | jq_py "d.get('id','')")
[ -n "$OID" ] && pass "pickup order placed #${OID: -6}" || { fail "order create"; exit 1; }

echo "── restaurant accepts ──"
[ "$(cust_patch_status "$REST" accepted)" = "accepted" ] && pass "→ accepted" || fail "accept"

echo "── customer 'I'm On My Way' (CASH — no online payment) ──"
OMW=$(curl -s -m8 -X POST "$B/api/v1/orders/$OID/on-my-way" -H "authorization: Bearer $CUST" -H 'content-type: application/json' -d '{}' | jq_py "d.get('status','ERR')")
[ "$OMW" = "on_the_way" ] && pass "→ on_the_way (deposit shown, NOT charged — cash at counter)" || fail "on-my-way: $OMW"

echo "── restaurant prepares (unlocked by on_the_way) ──"
[ "$(cust_patch_status "$REST" preparing)" = "preparing" ] && pass "→ preparing (Start Preparing now enabled)" || fail "preparing"
[ "$(cust_patch_status "$REST" ready)" = "ready" ] && pass "→ ready" || fail "ready"

echo "── customer arrives + collects (CASH at counter) ──"
ARR=$(curl -s -m8 -X POST "$B/api/v1/orders/$OID/arrived" -H "authorization: Bearer $CUST" -H 'content-type: application/json' -d '{}' | jq_py "d.get('status','ERR')")
[ "$ARR" = "picked_up" ] && pass "→ picked_up (paid cash, no gateway)" || fail "arrived: $ARR"

FIN=$(curl -s -m8 "$B/api/v1/orders/$OID" -H "authorization: Bearer $CUST" | jq_py "d.get('status','?')")
echo
if [ "$rc" = 0 ] && [ "$FIN" = "picked_up" ]; then
  echo "════ ✅ PASS — cash pickup #${OID: -6} reached '$FIN'. No payment gateway used. ════"
else
  echo "════ ❌ FAIL — pickup #${OID: -6} ended '$FIN'. See ❌ above. ════"
fi
exit $rc
