#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
here=.claude/skills/verify-kame
tmp=$(mktemp -d); pids=""
trap 'kill $pids 2>/dev/null || true; rm -rf "$tmp"' EXIT
free() { node -e 'const s=require("net").createServer().listen(0,()=>{console.log(s.address().port);s.close()})'; }
npm run build >/dev/null
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
[ -x "$CHROME" ] || CHROME=$(command -v google-chrome chromium chromium-browser | head -1)
[ -x "$CHROME" ] || { echo "no Chrome found; set CHROME"; exit 1; }
out=${YAGURA_EVIDENCE:-$tmp}
cat >"$tmp/stub.mjs" <<'JS'
import http from 'node:http';
http.createServer((q,r)=>{r.writeHead(q.url==='/api/health'?200:404,{'content-type':'application/json'});r.end('{}')}).listen(+process.argv[2]);
JS
up1=$(free); node "$tmp/stub.mjs" "$up1" & pids="$pids $!"
up2=$(free); node "$tmp/stub.mjs" "$up2" & s2=$!; pids="$pids $s2"
unset ECOSYSTEM_RISU_URL ECOSYSTEM_TANUKI_URL
dead=$(free)
p=$(free)
ECOSYSTEM_RISU_URL="http://127.0.0.1:$up1" ECOSYSTEM_TANUKI_URL="http://127.0.0.1:$up2" \
  PORT=$p KAME_DB="$tmp/kame.db" node dist/server/index.js >"$tmp/kame.log" 2>&1 & pids="$pids $!"
for _ in $(seq 1 50); do curl -fs "http://localhost:$p/api/health" >/dev/null 2>&1 && break; sleep 0.2; done
curl -fsS "http://localhost:$p/api/ecosystem-status" | tee "$out/ecosystem-status-1.json"; echo
[ "$(cat "$out/ecosystem-status-1.json")" = '{"risu":"up","tanuki":"up"}' ] || { echo "FAIL: status body"; exit 1; }
node $here/ui-ecosystem.mjs "$CHROME" "http://localhost:$p" "$tmp/c1" risu=up,tanuki=up
kill "$s2"; wait "$s2" 2>/dev/null || true
curl -fsS "http://localhost:$p/api/ecosystem-status" | tee "$out/ecosystem-status-2.json"; echo
[ "$(cat "$out/ecosystem-status-2.json")" = '{"risu":"up","tanuki":"down"}' ] || { echo "FAIL: status body after stopping tanuki"; exit 1; }
node $here/ui-ecosystem.mjs "$CHROME" "http://localhost:$p" "$tmp/c2" risu=up,tanuki=down
curl -fsS "http://localhost:$p/api/health" | grep -q '"status":"ok"' || { echo "FAIL: health broken with siblings down"; exit 1; }
curl -fsS "http://localhost:$p/api/health" | grep -q '"status":"ok"' || { echo "FAIL: kame /api/health"; exit 1; }
echo "ecosystem drive OK"
