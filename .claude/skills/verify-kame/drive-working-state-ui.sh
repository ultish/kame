#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
here=.claude/skills/verify-kame
tmp=$(mktemp -d); pids=""
trap 'kill $pids 2>/dev/null || true; sleep 1; rm -rf "$tmp" || true' EXIT
free() { node -e 'const s=require("net").createServer().listen(0,()=>{console.log(s.address().port);s.close()})'; }
npm run build >/dev/null
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
[ -x "$CHROME" ] || CHROME=$(command -v google-chrome chromium chromium-browser | head -1)
[ -x "$CHROME" ] || { echo "no Chrome found; set CHROME"; exit 1; }
cat >"$tmp/stub.mjs" <<'JS'
import http from 'node:http';
const f={version:1,loan:{balance:600000,annualRate:0.06,offsetBalance:50000,remainingYears:25,interestOnly:false},people:[]};
const s={version:1,strategies:[{id:'abc',label:'Recycle 60k',startDate:'2027-01-01',horizonYears:2,allocation:{offset:40000,debt_recycle_you_growth:60000},debtRecycledAmount:60000,targets:{final:{netWealth:43041.27}}}]};
http.createServer((q,r)=>{const b=q.url==='/api/health'?{ok:true}:q.url==='/api/v1/finances'?f:q.url==='/api/v1/strategies'?s:null;
r.writeHead(b?200:404,{'content-type':'application/json'});r.end(JSON.stringify(b??{}))}).listen(+process.argv[2]);
JS
sp=$(free); node "$tmp/stub.mjs" "$sp" & pids="$pids $!"
p=$(free)
TANUKI_URL="http://127.0.0.1:$sp" PORT=$p KAME_DB="$tmp/kame.db" node dist/server/index.js >"$tmp/kame.log" 2>&1 & pids="$pids $!"
for _ in $(seq 1 50); do curl -fs "http://localhost:$p/api/health" >/dev/null 2>&1 && break; sleep 0.2; done
node $here/ui-working-state.mjs "$CHROME" "http://127.0.0.1:$p" "$tmp/chrome"
echo "working-state ui drive OK"
