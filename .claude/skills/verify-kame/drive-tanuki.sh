#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
tmp=$(mktemp -d); out=${YAGURA_EVIDENCE:-$tmp}; mkdir -p "$out"
pids=""
trap 'kill $pids 2>/dev/null || true; rm -rf "$tmp"' EXIT
free() { node -e 'const s=require("net").createServer().listen(0,()=>{console.log(s.address().port);s.close()})'; }
[ -f dist/server/index.js ] || npm run build >/dev/null
cat >"$tmp/stub.mjs" <<'JS'
import http from 'node:http';
const f={version:1,loan:{balance:600000,annualRate:0.06,offsetBalance:50000,remainingYears:25,interestOnly:false},people:[]};
const s={version:1,strategies:[{id:'abc',label:'Recycle 60k',startDate:'2027-01-01',horizonYears:2,allocation:{offset:40000,debt_recycle_you_growth:60000},debtRecycledAmount:60000,targets:{final:{netWealth:43041.27}}}]};
http.createServer((q,r)=>{const b=q.url==='/api/health'?{ok:true}:q.url==='/api/v1/finances'?f:q.url==='/api/v1/strategies'?s:null;
r.writeHead(b?200:404,{'content-type':'application/json'});r.end(JSON.stringify(b??{}))}).listen(+process.argv[2]);
JS
node "$tmp/stub.mjs" "$(free)" & echo
sp=$(free); node "$tmp/stub.mjs" "$sp" & pids="$pids $!"
start() { # name port env...
  local n=$1 p=$2; shift 2
  env "$@" PORT=$p KAME_DB="$tmp/$n/kame.db" node dist/server/index.js >"$tmp/$n.log" 2>&1 & pids="$pids $!"
  for _ in $(seq 1 50); do curl -fs "http://localhost:$p/api/health" >/dev/null 2>&1 && break; sleep 0.2; done
}
unset TANUKI_URL
a=$(free); start unset "$a" HOME="$HOME"
b=$(free); start dead "$b" TANUKI_URL="http://127.0.0.1:$(free)"
c=$(free); start up "$c" TANUKI_URL="http://127.0.0.1:$sp"
eq() { [ "$1" = "$2" ] || { echo "differs: got $1 expected $2"; exit 1; }; }
for p in $a $b; do
  eq "$(curl -fsS "localhost:$p/api/tanuki/status")" '{"available":false}'
  eq "$(curl -s -o "$out/down-import.json" -w '%{http_code}' "localhost:$p/api/tanuki/import")" 503
  eq "$(cat "$out/down-import.json")" '{"available":false}'
  eq "$(curl -fsS "localhost:$p/api/health")" '{"status":"ok","db":"ok"}'
  eq "$(curl -fsS "localhost:$p/api/scenarios")" '[]'
done
eq "$(curl -fsS "localhost:$c/api/tanuki/status")" '{"available":true}'
curl -fsS "localhost:$c/api/tanuki/import" >"$out/import.json"
node -e '
const r=JSON.parse(require("fs").readFileSync(process.argv[1]));
const i=r.inputs;
const ok=r.available===true&&i.principal===600000&&i.ratePct===6&&i.termYears===25&&i.frequency==="monthly"&&i.offsetStart===50000&&i.offsetContribution===0&&
 r.repayment.amount===3865.81&&r.repayment.frequency==="monthly"&&r.strategies.length===1&&r.strategies[0].id==="abc"&&r.strategies[0].isDebtRecycling===true;
if(!ok){console.error("import differs",JSON.stringify(r));process.exit(1)}' "$out/import.json"
echo "tanuki drive OK"
