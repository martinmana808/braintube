#!/usr/bin/env bash
# Smoke test for /.netlify/functions/share with curl.
#
#   BT_TOKEN=bt_xxx scripts/smoke-share.sh                      # against netlify dev (http://localhost:8888)
#   BASE=https://braintube808.netlify.app BT_TOKEN=bt_xxx scripts/smoke-share.sh
#
# Optional:
#   BT_REVOKED_TOKEN=bt_yyy   a token you revoked in Settings (checks the 401)
#   ONLY_INSPECT=1            skip every case that writes
#
# WARNING: the write cases save items and follow channels for the token's
# owner (3Blue1Brown, Rick Astley, Veritasium, example.com, an Instagram test
# post). Back up first (node scripts/backup-supabase.mjs) and clean up after.

set -u

BASE="${BASE:-http://localhost:8888}"
ENDPOINT="$BASE/.netlify/functions/share"
TOKEN="${BT_TOKEN:-}"

if [ -z "$TOKEN" ]; then
  echo "Set BT_TOKEN to a share token (BrainTube → Settings → Share from iPhone)." >&2
  exit 1
fi

pretty() {
  if command -v jq >/dev/null 2>&1; then jq -c . 2>/dev/null || cat; else cat; fi
}

# run <name> <expected status> <auth token or "-"> <json body or raw> [method]
run() {
  local name="$1" expected="$2" token="$3" body="$4" method="${5:-POST}"
  local tmp status mark
  tmp="$(mktemp)"
  if [ "$token" = "-" ]; then
    status=$(curl -s -o "$tmp" -w '%{http_code}' -X "$method" -H 'Content-Type: application/json' --data "$body" "$ENDPOINT")
  else
    status=$(curl -s -o "$tmp" -w '%{http_code}' -X "$method" -H 'Content-Type: application/json' \
      -H "Authorization: Bearer $token" --data "$body" "$ENDPOINT")
  fi
  if [ "$status" = "$expected" ]; then mark="ok  "; else mark="FAIL"; fi
  printf '%s %-48s %s (expected %s)  ' "$mark" "$name" "$status" "$expected"
  pretty < "$tmp"
  echo
  rm -f "$tmp"
}

echo "Endpoint: $ENDPOINT"
echo

echo "== Auth and validation"
run "no token"                     401 -                       '{"input":"https://example.com","action":"inspect"}'
run "invalid token"                401 "bt_invalidinvalidinvalidinvalidinvalidinvalid0" '{"input":"https://example.com","action":"inspect"}'
if [ -n "${BT_REVOKED_TOKEN:-}" ]; then
  run "revoked token"              401 "$BT_REVOKED_TOKEN"     '{"input":"https://example.com","action":"inspect"}'
fi
run "GET is not allowed"           405 "$TOKEN"                '' GET
run "body is not JSON"             400 "$TOKEN"                'input=https://example.com'
run "missing input"                400 "$TOKEN"                '{"action":"inspect"}'
run "text without a link"          400 "$TOKEN"                '{"input":"hello there","action":"inspect"}'
run "unknown action"               400 "$TOKEN"                '{"input":"https://example.com","action":"delete"}'
run "instagram profile"            422 "$TOKEN"                '{"input":"https://www.instagram.com/natgeo/","action":"inspect"}'
run "follow a web page"            422 "$TOKEN"                '{"input":"https://example.com","action":"follow_source"}'

echo
echo "== Inspect (never writes)"
run "youtu.be with ?si="           200 "$TOKEN"                '{"input":"https://youtu.be/aircAruvnKk?si=Ab12Cd34","action":"inspect"}'
run "shorts"                       200 "$TOKEN"                '{"input":"https://youtube.com/shorts/dQw4w9WgXcQ?feature=share","action":"inspect"}'
run "m.youtube.com watch&t="       200 "$TOKEN"                '{"input":"https://m.youtube.com/watch?v=aircAruvnKk&t=90","action":"inspect"}'
run "channel @handle"              200 "$TOKEN"                '{"input":"https://www.youtube.com/@veritasium","action":"inspect"}'
run "instagram reel in share text" 200 "$TOKEN"                '{"input":"Mirá esto https://www.instagram.com/reel/C3xYz12AbCd/?igsh=MWQ1ZGUxMzBkMA==","action":"inspect"}'
run "web page with utm_*"          200 "$TOKEN"                '{"input":"https://example.com/?utm_source=smoke&utm_medium=test","action":"inspect"}'

if [ "${ONLY_INSPECT:-}" = "1" ]; then
  echo
  echo "ONLY_INSPECT=1: skipping write cases."
  exit 0
fi

echo
echo "== Writes"
run "save video"                   200 "$TOKEN"                '{"input":"https://youtu.be/aircAruvnKk?si=Ab12Cd34","action":"save_item","note":"smoke test"}'
run "save video again (duplicate)" 200 "$TOKEN"                '{"input":"https://www.youtube.com/watch?v=aircAruvnKk&t=30","action":"save_item"}'
run "follow channel from video"    200 "$TOKEN"                '{"input":"https://youtu.be/aircAruvnKk","action":"follow_source"}'
run "follow again (duplicate)"     200 "$TOKEN"                '{"input":"https://youtu.be/aircAruvnKk","action":"follow_source"}'
run "both (label as action)"       200 "$TOKEN"                '{"input":"https://youtube.com/shorts/dQw4w9WgXcQ?feature=share","action":"Both"}'
run "follow channel by @handle"    200 "$TOKEN"                '{"input":"https://www.youtube.com/@veritasium/videos","action":"Follow channel"}'
run "save web page"                200 "$TOKEN"                '{"input":"https://example.com/?utm_source=smoke","action":"Save page"}'
run "save web page (duplicate)"    200 "$TOKEN"                '{"input":"http://www.example.com/?fbclid=abc","action":"save_item"}'
run "save instagram post"          200 "$TOKEN"                '{"input":"https://www.instagram.com/reel/C3xYz12AbCd/?igsh=MWQ1ZGUxMzBkMA==","action":"Save post"}'
run "inspect after saving"         200 "$TOKEN"                '{"input":"https://youtu.be/aircAruvnKk","action":"inspect"}'
