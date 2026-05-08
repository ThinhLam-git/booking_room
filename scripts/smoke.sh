#!/usr/bin/env bash
set -euo pipefail

BASE="${BASE:-http://localhost:3000}"

echo "Smoke testing $BASE"

echo "[1/6] GET /healthz"
curl -fsS "$BASE/healthz" | grep -q '"ok":true'

echo "[2/6] GET /api/bookings (initial list)"
BODY=$(curl -fsS "$BASE/api/bookings")
COUNT=$(printf '%s' "$BODY" | grep -o '"id"' | wc -l | tr -d ' ' || true)
echo "      initial count: ${COUNT:-0}"

echo "[3/6] POST /api/bookings (create)"
NEW=$(curl -fsS -X POST "$BASE/api/bookings" \
  -H 'content-type: application/json' \
  -d '{"title":"Smoke test","bookedBy":"Smoke","start":"2099-01-01T10:00:00.000Z","end":"2099-01-01T11:00:00.000Z","notes":"automated"}')
ID=$(echo "$NEW" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
[ -n "$ID" ] || { echo "      FAIL: no id returned"; echo "$NEW"; exit 1; }
echo "      created id=$ID"

echo "[4/6] POST /api/bookings (conflict expected)"
HTTP=$(curl -s -o /tmp/conflict.json -w '%{http_code}' -X POST "$BASE/api/bookings" \
  -H 'content-type: application/json' \
  -d '{"title":"Clasher","bookedBy":"Other","start":"2099-01-01T10:30:00.000Z","end":"2099-01-01T11:30:00.000Z"}')
[ "$HTTP" = "409" ] || { echo "      FAIL: expected 409, got $HTTP"; cat /tmp/conflict.json; exit 1; }
echo "      got 409 as expected"

echo "[5/6] PATCH /api/bookings/$ID"
curl -fsS -X PATCH "$BASE/api/bookings/$ID" \
  -H 'content-type: application/json' \
  -d '{"title":"Smoke test (renamed)","bookedBy":"Smoke","start":"2099-01-01T10:00:00.000Z","end":"2099-01-01T11:00:00.000Z","notes":"automated"}' \
  > /dev/null
echo "      patched"

echo "[6/6] DELETE /api/bookings/$ID"
HTTP=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$BASE/api/bookings/$ID")
[ "$HTTP" = "204" ] || { echo "      FAIL: expected 204, got $HTTP"; exit 1; }
echo "      deleted"

echo "smoke OK"
