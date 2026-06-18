#!/usr/bin/env bash
#
# fnf-smoke-test.sh — one-command end-to-end smoke test of the FNF critical path.
#
# Drives the whole make-or-break flow against a running backend, across all
# three real roles, and asserts the order reaches `delivered`:
#   customer login (pilot OTP, no SMS) -> browse -> place CASH order ->
#   restaurant accept/prepare/ready -> driver assign + live location ->
#   picked_up/out_for_delivery -> customer sees status+dot -> delivered.
#
# Usage:   scripts/fnf-smoke-test.sh [BASE_URL]
# Example: scripts/fnf-smoke-test.sh http://localhost:8081   (default)
#
# Requires: a running backend with the seed loaded (restaurant owner 9999000002).
# Login must be OPEN or the three phones below must be in PILOT_OTP_PHONES.
# Exits non-zero if any step fails.

set -uo pipefail
B="${1:-http://localhost:8081}"

CUST_PHONE=9000000111
REST_PHONE=9999000002   # seeded restaurant owner (Pizza Hut / Burger King / Amber*)
DRV_PHONE=9000000222

rc=0
jq_py() { python3 -c "import sys,json;d=json.load(sys.stdin);print($1)" 2>/dev/null; }
pass() { echo "  ✅ $1"; }
fail() { echo "  ❌ $1"; rc=1; }
login() { # phone role -> token
  local code tok
  code=$(curl -s -m8 -X POST "$B/api/v1/auth/otp/request" -H 'content-type: application/json' -d "{\"phone\":\"$1\"}" | jq_py "d.get('devCode','')")
  tok=$(curl -s -m8 -X POST "$B/api/v1/auth/otp/verify" -H 'content-type: application/json' -d "{\"phone\":\"$1\",\"code\":\"$code\",\"role\":\"$2\"}" | jq_py "d.get('token','')")
  echo "$tok"
}
rupees() { case "$1" in (''|*[!0-9]*) echo "?";; (*) echo "$(( $1 / 100 ))";; esac; }

echo "════ STEP 1: Customer login (pilot OTP, no SMS) ════"
CUST=$(login "$CUST_PHONE" customer)
[ -n "$CUST" ] && pass "customer logged in" || { fail "customer login"; exit 1; }

echo "════ STEP 2: Browse — trending + menu ════"
TR=$(curl -s -m8 "$B/api/v1/restaurants/trending?lat=28.67&lng=77.43&limit=30" -H "authorization: Bearer $CUST")
RID=$(echo "$TR" | jq_py "next((r['id'] for r in d if 'Pizza Hut' in r['name']), d[0]['id'])")
RNAME=$(echo "$TR" | jq_py "next((r['name'] for r in d if 'Pizza Hut' in r['name']), d[0]['name'])")
[ -n "$RID" ] && pass "browsed $(echo "$TR" | jq_py 'len(d)') restaurants; picked: $RNAME" || { fail "trending"; exit 1; }
MENU=$(curl -s -m8 "$B/api/v1/restaurants/$RID/menu" -H "authorization: Bearer $CUST")
INAME=$(echo "$MENU" | jq_py "d[0]['menu_item_name']")
IPRICE=$(echo "$MENU" | jq_py "d[0]['price_paise']")
[ -n "$IPRICE" ] && pass "menu loaded; item: $INAME (₹$(rupees "$IPRICE"))" || { fail "menu"; exit 1; }

echo "════ STEP 3: Place CASH delivery order ════"
ORD=$(curl -s -m8 -X POST "$B/api/v1/orders" -H "authorization: Bearer $CUST" -H 'content-type: application/json' \
  -d "{\"restaurantId\":\"$RID\",\"orderType\":\"delivery\",\"deliveryAddress\":\"A-12 Ahinsa Khand 2, Indirapuram\",\"deliveryLat\":28.6420,\"deliveryLng\":77.3710,\"items\":[{\"name\":\"$INAME\",\"quantity\":1,\"pricePaise\":$IPRICE}]}")
OID=$(echo "$ORD" | jq_py "d.get('id','')")
OTOT=$(echo "$ORD" | jq_py "d.get('total_paise','')")
[ -n "$OID" ] && pass "order placed #${OID: -6} total=₹$(rupees "$OTOT")" || { fail "order create: $ORD"; exit 1; }

echo "════ STEP 4: Restaurant accepts → preparing → ready ════"
REST=$(login "$REST_PHONE" restaurant)
[ -n "$REST" ] && pass "restaurant owner logged in" || { fail "restaurant login"; exit 1; }
for st in accepted preparing ready; do
  got=$(curl -s -m8 -X PATCH "$B/api/v1/orders/$OID/status" -H "authorization: Bearer $REST" -H 'content-type: application/json' -d "{\"status\":\"$st\"}" | jq_py "d.get('status','ERR')")
  [ "$got" = "$st" ] && pass "→ $st" || fail "transition $st: $got"
done

echo "════ STEP 5: Driver assigns + shares live location ════"
DRV=$(login "$DRV_PHONE" driver)
[ -n "$DRV" ] && pass "driver logged in" || { fail "driver login"; exit 1; }
echo "$(curl -s -m8 -X PATCH "$B/api/v1/orders/$OID/assign" -H "authorization: Bearer $DRV")" | jq_py "d.get('driver_id','')" | grep -q . && pass "driver self-assigned" || fail "assign"
LCODE=$(curl -s -m8 -o /dev/null -w "%{http_code}" -X POST "$B/api/v1/tracking/orders/$OID/location" -H "authorization: Bearer $DRV" -H 'content-type: application/json' -d '{"lat":28.6530,"lng":77.3905,"heading":210,"speed":18}')
case "$LCODE" in 200|201) pass "driver location pushed (live dot) [$LCODE]";; *) fail "location push [$LCODE]";; esac
for st in picked_up out_for_delivery; do
  got=$(curl -s -m8 -X PATCH "$B/api/v1/orders/$OID/status" -H "authorization: Bearer $DRV" -H 'content-type: application/json' -d "{\"status\":\"$st\"}" | jq_py "d.get('status','ERR')")
  [ "$got" = "$st" ] && pass "→ $st" || fail "transition $st: $got"
done

echo "════ STEP 6: Customer sees status + driver location ════"
curl -s -m8 "$B/api/v1/orders/$OID" -H "authorization: Bearer $CUST" | jq_py "'  status='+d.get('status','?')+' driver_assigned='+('yes' if d.get('driver_id') else 'no')"
curl -s -m8 "$B/api/v1/tracking/orders/$OID/location" -H "authorization: Bearer $CUST" | jq_py "'  last driver loc: '+str(d.get('lat'))+','+str(d.get('lng'))"

echo "════ STEP 7: Delivered ════"
got=$(curl -s -m8 -X PATCH "$B/api/v1/orders/$OID/status" -H "authorization: Bearer $DRV" -H 'content-type: application/json' -d '{"status":"delivered"}' | jq_py "d.get('status','ERR')")
[ "$got" = "delivered" ] && pass "→ delivered 🎉" || fail "deliver: $got"
FIN=$(curl -s -m8 "$B/api/v1/orders/$OID" -H "authorization: Bearer $CUST" | jq_py "d.get('status','?')")

echo
if [ "$rc" = 0 ] && [ "$FIN" = "delivered" ]; then
  echo "════ ✅ PASS — order #${OID: -6} reached '$FIN'. Critical path is green. ════"
else
  echo "════ ❌ FAIL — order #${OID: -6} ended '$FIN'. See ❌ above. ════"
fi
exit $rc
