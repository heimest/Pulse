#!/usr/bin/env bash
# Smoke the RabbitMQ event path: create monitor → outbox → checker → CheckCompleted.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

MONITOR_URL="${MONITOR_URL:-http://127.0.0.1:3000}"
CORR="eda-smoke-$(date +%s)"

echo "==> health"
curl -fsS "$MONITOR_URL/health/ready" >/dev/null

echo "==> create monitor (correlation $CORR)"
CREATE="$(curl -fsS -X POST "$MONITOR_URL/monitors" \
  -H "content-type: application/json" \
  -H "x-correlation-id: $CORR" \
  -d '{"name":"eda-smoke","url":"https://example.com","intervalSeconds":30}')"
MONITOR_ID="$(printf '%s' "$CREATE" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')"
echo "monitor_id=$MONITOR_ID"

echo "==> wait for CheckCompleted persistence"
DEADLINE=$((SECONDS + 60))
FOUND=0
while (( SECONDS < DEADLINE )); do
  CHECKS="$(curl -fsS "$MONITOR_URL/monitors/$MONITOR_ID/checks" || true)"
  COUNT="$(printf '%s' "$CHECKS" | python3 -c 'import json,sys; print(len(json.load(sys.stdin)))' 2>/dev/null || echo 0)"
  if [[ "$COUNT" != "0" ]]; then
    FOUND=1
    echo "$CHECKS" | python3 -m json.tool
    break
  fi
  sleep 2
done

if [[ "$FOUND" != "1" ]]; then
  echo "timed out waiting for check results via event path" >&2
  curl -fsS "$MONITOR_URL/metrics/eda" | python3 -m json.tool || true
  exit 1
fi

STATUS_URL="${STATUS_URL:-http://127.0.0.1:3003}"
echo "==> status projection"
DEADLINE=$((SECONDS + 30))
CARD=""
while (( SECONDS < DEADLINE )); do
  CARD="$(curl -fsS "$STATUS_URL/statuses/$MONITOR_ID" || true)"
  if printf '%s' "$CARD" | python3 -c 'import json,sys; card=json.load(sys.stdin); assert set(card)=={"monitorId","name","status","lastCheckedAt"}'; then
    echo "$CARD" | python3 -m json.tool
    break
  fi
  CARD=""
  sleep 2
done

if [[ -z "$CARD" ]]; then
  echo "timed out waiting for status projection" >&2
  curl -fsS "$STATUS_URL/metrics/eda" | python3 -m json.tool || true
  exit 1
fi

echo "==> eda metrics"
curl -fsS "$MONITOR_URL/metrics/eda" | python3 -m json.tool
echo "OK eda smoke"
