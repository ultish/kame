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

CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
[ -x "$CHROME" ] || CHROME=$(command -v google-chrome chromium chromium-browser | head -1)
[ -x "$CHROME" ] || { echo "no Chrome found; set CHROME"; exit 1; }
npx esbuild src/client/model.ts --bundle --platform=node --format=esm --outfile="$tmp/model.mjs" --log-level=error
expect() { node --input-type=module -e "import {buildView,DEFAULT_INPUTS} from '$tmp/model.mjs'; const c=buildView({...DEFAULT_INPUTS,...JSON.parse(process.argv[1])}).cards; console.log(JSON.stringify(c))" "$1"; }
dom() { "$CHROME" --headless=new --disable-gpu --no-sandbox --user-data-dir="$tmp/chrome" --virtual-time-budget=5000 --dump-dom "$1" 2>/dev/null; }
check_page() { # url, overrides json, name
  dom "$1" >"$out/$3.html"
  for s in with-offset without-offset gap; do
    [ "$(grep -o "data-series=\"$s\"" "$out/$3.html" | wc -l)" -eq 1 ] || { echo "$3: missing series $s"; exit 1; }
  done
  want=$(expect "$2")
  for pair in payoff-date:payoffDate years-saved:yearsSaved interest-saved:interestSaved; do
    k=${pair%%:*}; f=${pair##*:}
    exp=$(node -e "console.log(JSON.parse(process.argv[1])[process.argv[2]])" "$want" "$f")
    got=$(grep -o "data-card=\"$k\">[^<]*<" "$out/$3.html" | sed 's/.*">//;s/<$//')
    [ "$got" = "$exp" ] || { echo "$3: card $k got '$got' expected '$exp'"; exit 1; }
  done
  echo "$3 cards ok: $want"
}
check_page "http://localhost:$port/" '{}' default
check_page "http://localhost:$port/?offsetStart=0" '{"offsetStart":0}' offset-zero
grep -q 'data-card="years-saved">0.0 yrs<' "$out/offset-zero.html" && grep -q 'data-card="interest-saved">\$0<' "$out/offset-zero.html" || { echo "offset 0 savings not zero"; exit 1; }
npx esbuild src/client/charts.ts --bundle --platform=node --format=esm --outfile="$tmp/charts.mjs" --log-level=error
check_charts() { # name, overrides json
  node --input-type=module -e "
    import fs from 'node:fs';
    import {buildView,DEFAULT_INPUTS} from '$tmp/model.mjs';
    import {paymentSplit,sensitivityGrid} from '$tmp/charts.mjs';
    const html=fs.readFileSync(process.argv[1],'utf8');
    const inp={...DEFAULT_INPUTS,...JSON.parse(process.argv[2])};
    const v=buildView(inp); const sp=paymentSplit(v.result);
    const fail=m=>{console.error(process.argv[1]+': '+m);process.exit(1)};
    const attr=(tag,n)=>{const m=new RegExp(tag+'[^>]*?'+n+'=\\"([^\\"]*)\\"').exec(html);return m&&m[1]};
    for (const [run,key,tot] of [['with-offset','withOffset',v.result.summary.totalInterestWithOffset],['without-offset','withoutOffset',v.result.summary.totalInterestWithoutOffset]]) {
      const re=new RegExp('data-split=\\"'+run+'\\"[^>]*data-total-interest=\\"([^\\"]*)\\"[^>]*data-total-principal=\\"([^\\"]*)\\"');
      const m=re.exec(html); if(!m) fail('no split chart '+run);
      const ti=sp[key].reduce((a,b)=>a+b.interest,0), tp=sp[key].reduce((a,b)=>a+b.principal,0);
      if(Math.abs(+m[1]-tot)>0.01||Math.abs(+m[1]-ti)>0.01) fail(run+' interest '+m[1]+' != engine '+tot);
      if(Math.abs(+m[2]-inp.principal)>0.01||Math.abs(+m[2]-tp)>0.01) fail(run+' principal '+m[2]+' != '+inp.principal);
      const bars=(html.match(new RegExp('data-run=\\"'+run+'\\" data-part=\\"interest\\"','g'))||[]).length;
      if(bars!==sp[key].length) fail(run+' interest bars '+bars+' != '+sp[key].length);
    }
    const g=sensitivityGrid(inp);
    const cells=[...html.matchAll(/data-sens-cell=\\"\\" data-balance=\\"([^\\"]*)\\" data-contribution=\\"([^\\"]*)\\" data-payoff=\\"([^\\"]*)\\"/g)];
    if(cells.length!==g.cells.length) fail('sensitivity cells '+cells.length+' != '+g.cells.length);
    for (const c of g.cells){const m=cells.find(x=>+x[1]===c.balance&&+x[2]===c.contribution); if(!m||m[3]!==c.payoffDate) fail('cell '+c.balance+'/'+c.contribution+' payoff '+(m&&m[3])+' != '+c.payoffDate)}
    for (const k of g.contributions){const col=cells.filter(x=>+x[2]===k).sort((a,b)=>a[1]-b[1]); for(let i=1;i<col.length;i++) if(col[i][3]>col[i-1][3]) fail('higher balance pays off later at contribution '+k)}
    console.log(process.argv[1]+' charts ok: '+sp.withOffset.length+'/'+sp.withoutOffset.length+' split bars, '+cells.length+' cells');
  " "$out/$1.html" "$2"
}
check_charts default '{}'
check_charts offset-zero '{"offsetStart":0}'
dom "http://localhost:$port/?principal=300000&ratePct=4&termYears=20&frequency=fortnightly&offsetContribution=500" >"$out/changed.html"
check_charts changed '{"principal":300000,"ratePct":4,"termYears":20,"frequency":"fortnightly","offsetContribution":500}'
cmp -s "$out/default.html" "$out/changed.html" && { echo "charts did not change with inputs"; exit 1; }
echo "kame drive OK on port $port"
