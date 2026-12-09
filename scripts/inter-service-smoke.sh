#!/usr/bin/env bash
# Black-box check of the Monitor -> Checker call.
# nominal: invalid input is 400, and a live checker answers the saga.
# degraded: the checker is stopped, so the saga returns 503 and stores nothing.
set -euo pipefail

MODE="${1:-nominal}"
MONITOR_URL="${MONITOR_URL:-http://127.0.0.1:3000}"

request() {
  local output="$1"
  shift
  curl -sS -o "$output" -w "%{http_code}" "$@"
}

if [[ "$MODE" == "nominal" ]]; then
  invalid="$(request /tmp/pulse-inter-invalid.json \
    -X POST "$MONITOR_URL/monitors/saga" \
    -H "content-type: application/json" \
    -d '{"name":"bad","url":"not-a-url"}')"
  if [[ "$invalid" != "400" ]]; then
    echo "expected 400 for an invalid url, got $invalid" >&2
    exit 1
  fi

  created="$(request /tmp/pulse-inter-created.json \
    -X POST "$MONITOR_URL/monitors/saga" \
    -H "content-type: application/json" \
    -d '{"name":"inter-service","url":"https://example.com","intervalSeconds":30}')"
  if [[ "$created" != "201" ]]; then
    echo "expected 201 from a reachable checker, got $created" >&2
    cat /tmp/pulse-inter-created.json >&2 || true
    exit 1
  fi
  echo "nominal inter-service call returned 201"
  exit 0
fi

if [[ "$MODE" == "degraded" ]]; then
  code="$(request /tmp/pulse-inter-degraded.json \
    -X POST "$MONITOR_URL/monitors/saga" \
    -H "content-type: application/json" \
    -d '{"name":"checker-down","url":"https://example.com","intervalSeconds":30}')"
  if [[ "$code" != "503" ]]; then
    echo "expected 503 while the checker is stopped, got $code" >&2
    cat /tmp/pulse-inter-degraded.json >&2 || true
    exit 1
  fi
  if curl -fsS "$MONITOR_URL/monitors" | python3 -c 'import json,sys; names=[item["name"] for item in json.load(sys.stdin)]; assert "checker-down" not in names'; then
    echo "degraded inter-service call returned 503 and stored nothing"
    exit 0
  fi
  echo "503 response left a monitor behind" >&2
  exit 1
fi

echo "usage: $0 nominal|degraded" >&2
exit 1
