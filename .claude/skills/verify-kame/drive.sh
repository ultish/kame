#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."

tmp=$(mktemp -d)
out=${YAGURA_EVIDENCE:-$tmp}
mkdir -p "$out"
pid=""
cleanup() { [ -n "$pid" ] && kill "$pid" 2>/dev/null || true; rm -rf "$tmp"; }
trap cleanup EXIT

npm test
npm run build
test -f dist/client/index.html

port=$(node -e 'const s=require("net").createServer().listen(0,()=>{console.log(s.address().port);s.close()})')
PORT=$port KAME_DB="$tmp/data/kame.db" npm start >"$tmp/server.log" 2>&1 &
pid=$!

for _ in $(seq 1 50); do
  curl -fs "http://localhost:$port/api/health" >/dev/null 2>&1 && break
  sleep 0.2
done

curl -fsS -D "$tmp/headers" "http://localhost:$port/api/health" >"$out/health.json"
grep -qi '^content-type: application/json' "$tmp/headers"
[ "$(cat "$out/health.json")" = '{"status":"ok","db":"ok"}' ] || { echo "unexpected health body: $(cat "$out/health.json")"; exit 1; }

curl -fsS "http://localhost:$port/" >"$out/index.html"
grep -q '<title>kame</title>' "$out/index.html"
grep -q '<script' "$out/index.html"
test -f "$tmp/data/kame.db"
echo "kame drive OK on port $port"
