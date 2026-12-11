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
bash "$(dirname "$0")/validate-palettes.sh"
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
grep -q '<link rel="icon" type="image/svg+xml" href="/favicon.svg"' "$out/index.html" || { echo "index.html lacks the favicon link"; exit 1; }
curl -fsS -D "$tmp/icon-headers" "http://localhost:$port/favicon.svg" >"$out/favicon.svg"
grep -qi '^content-type: image/svg+xml' "$tmp/icon-headers" || { echo "favicon not served as image/svg+xml"; exit 1; }
grep -q '<svg' "$out/favicon.svg" || { echo "favicon body is not an svg"; exit 1; }
test -f "$tmp/data/kame.db"

CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
[ -x "$CHROME" ] || CHROME=$(command -v google-chrome chromium chromium-browser | head -1)
[ -x "$CHROME" ] || { echo "no Chrome found; set CHROME"; exit 1; }
npx esbuild src/client/model.ts --bundle --platform=node --format=esm --outfile="$tmp/model.mjs" --log-level=error
expect() { node --input-type=module -e "import {buildView,DEFAULT_INPUTS,todayLocal} from '$tmp/model.mjs'; const c=buildView({...DEFAULT_INPUTS,...JSON.parse(process.argv[1])}, null, todayLocal()).cards; console.log(JSON.stringify(c))" "$1"; }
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
grep -q '<header[^>]*>.*data-brand="turtle".*<h1>kame</h1>' "$out/default.html" || { echo "header lacks turtle icon and kame name"; exit 1; }
today=$(date +%F)
grep -q "<tr><td>$today</td><td>\$500,000</td><td>\$500,000</td>" "$out/default.html" || { echo "default page: loan balance chart does not start at today $today"; exit 1; }
[ "$today" = "2026-01-01" ] || ! grep -q "2026-01-01" "$out/default.html" || { echo "default page still shows the old fixed start date"; exit 1; }
echo "chart first point is today: $today"
check_page "http://localhost:$port/?offsetStart=0" '{"offsetStart":0}' offset-zero
grep -q 'data-card="years-saved">0.0 yrs<' "$out/offset-zero.html" && grep -q 'data-card="interest-saved">\$0<' "$out/offset-zero.html" || { echo "offset 0 savings not zero"; exit 1; }
npx esbuild src/client/charts.ts --bundle --platform=node --format=esm --outfile="$tmp/charts.mjs" --log-level=error
check_charts() { node .claude/skills/verify-kame/check-charts.mjs "$tmp" "$out/$1.html" "$2"; }
check_charts default '{}'
check_charts offset-zero '{"offsetStart":0}'
dom "http://localhost:$port/?principal=300000&ratePct=4&termYears=20&frequency=fortnightly&offsetContribution=500" >"$out/changed.html"
check_charts changed '{"principal":300000,"ratePct":4,"termYears":20,"frequency":"fortnightly","offsetContribution":500}'
cmp -s "$out/default.html" "$out/changed.html" && { echo "charts did not change with inputs"; exit 1; }

api="http://localhost:$port/api/scenarios"
body='{"name":"Drive","inputs":{"principal":650000,"ratePct":5.5,"termYears":25,"frequency":"fortnightly","offsetStart":40000,"offsetContribution":200}}'
[ "$(curl -fsS "$api")" = '[]' ] || { echo "scenarios should start empty"; exit 1; }
curl -fsS -X POST -H 'content-type: application/json' -d "$body" "$api" >"$out/scenario-created.json"
sid=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).id)' "$out/scenario-created.json")
curl -fsS "$api" >"$out/scenarios.json"
node -e 'const l=JSON.parse(require("fs").readFileSync(process.argv[1]));if(l.length!==1||l[0].name!=="Drive"||l[0].inputs.principal!==650000||l[0].inputs.frequency!=="fortnightly")process.exit(1)' "$out/scenarios.json" || { echo "listed scenario differs"; exit 1; }
kill "$pid"; wait "$pid" 2>/dev/null || true
PORT=$port KAME_DB="$tmp/data/kame.db" npm start >>"$tmp/server.log" 2>&1 &
pid=$!
for _ in $(seq 1 50); do curl -fs "http://localhost:$port/api/health" >/dev/null 2>&1 && break; sleep 0.2; done
curl -fsS "$api/$sid" | grep -q '"name":"Drive"' || { echo "scenario lost after restart"; exit 1; }
[ "$(curl -fsS -X PUT -H 'content-type: application/json' -d '{"name":"Renamed","inputs":{"principal":700000,"ratePct":5,"termYears":20,"frequency":"monthly","offsetStart":0,"offsetContribution":0}}' "$api/$sid" | node -e 'const s=JSON.parse(require("fs").readFileSync(0));console.log(s.name,s.inputs.principal)')" = 'Renamed 700000' ] || { echo "PUT did not update"; exit 1; }
[ "$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$api/$sid")" = 204 ] || { echo "DELETE not 204"; exit 1; }
for m in GET DELETE; do [ "$(curl -s -o /dev/null -w '%{http_code}' -X $m "$api/$sid")" = 404 ] || { echo "$m after delete not 404"; exit 1; }; done
[ "$(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'content-type: application/json' -d "$body" "$api/99999")" = 404 ] || { echo "PUT unknown id not 404"; exit 1; }
echo "scenarios api ok"
node "$(dirname "$0")/ui-scenarios.mjs" "$CHROME" "http://localhost:$port" "$tmp/model.mjs" "$tmp/chrome-ui"
npx esbuild src/client/compareModel.ts --bundle --platform=node --format=esm --outfile="$tmp/compare.mjs" --log-level=error
node "$(dirname "$0")/ui-compare.mjs" "$CHROME" "http://localhost:$port" "$tmp/model.mjs" "$tmp/chrome-cmp" "$tmp/compare.mjs"
node "$(dirname "$0")/ui-recycling.mjs" "$CHROME" "http://localhost:$port" "$tmp/model.mjs" "$tmp/chrome-rec"
for f in Containerfile deploy/kame.container deploy/Caddyfile.snippet scripts/deploy-hana.sh docs/hana-server.md; do test -f "$f" || { echo "missing deploy artefact $f"; exit 1; }; done
grep -q 'Volume=.*:/data' deploy/kame.container && grep -q 'KAME_DB=/data/' deploy/kame.container || { echo "quadlet must mount a volume for the sqlite path"; exit 1; }
grep -q 'reverse_proxy 127.0.0.1:8791' deploy/Caddyfile.snippet || { echo "Caddy block missing"; exit 1; }
img="kame-verify-$$"
docker build -f Containerfile -t "$img" . >"$tmp/docker-build.log" 2>&1 || { tail -30 "$tmp/docker-build.log"; exit 1; }
cport=$(node -e 'const s=require("net").createServer().listen(0,()=>{console.log(s.address().port);s.close()})')
mkdir -p "$tmp/cdata" && chmod 777 "$tmp/cdata"
cid=$(docker run -d --rm -p "$cport:8791" -v "$tmp/cdata:/data" "$img")
trap 'docker rm -f "$cid" >/dev/null 2>&1 || true; docker rmi -f "$img" >/dev/null 2>&1 || true; cleanup' EXIT
for _ in $(seq 1 50); do curl -fs "http://localhost:$cport/api/health" >/dev/null 2>&1 && break; sleep 0.2; done
[ "$(curl -fsS "http://localhost:$cport/api/health")" = '{"status":"ok","db":"ok"}' ] || { echo "container health differs"; exit 1; }
curl -fsS "http://localhost:$cport/favicon.svg" | grep -q '<svg' || { echo "container lacks favicon"; exit 1; }
test -f "$tmp/cdata/kame.db" || { echo "sqlite not on the mounted volume"; exit 1; }
echo "container image ok"
echo "kame drive OK on port $port"
