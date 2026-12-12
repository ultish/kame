---
name: verify-kame
description: Verify the kame mortgage/offset simulator (React + Vite client, Node server, sqlite). Use to run tests, build, serve, and load the page or /api/health in a browser or with curl.
---

# verify-kame

kame is one Node process: it serves the built Vite client from `dist/client` and a JSON API (`/api/health`), backed by a sqlite file whose path comes from `KAME_DB`.

## Launch

```sh
npm install        # once per checkout
npm test           # vitest run
npm run build      # vite build (client) + tsc (server) into dist/
PORT=4173 KAME_DB=/tmp/kame-verify/kame.db npm start
```

Ready means `GET /api/health` returns 200. The server logs `kame listening on http://localhost:<PORT>`. Env: `PORT` (default 3000), `KAME_DB` (default `./kame.db`). The DB file and its parent directory are created on start from an empty state.

Teardown: kill the PID you started (`$!`), then remove your temp dir. Never kill by process name.

## Doctor

```sh
curl -fsS http://localhost:$PORT/api/health   # expect {"status":"ok","db":"ok"}
```

## Drive

One scripted drive covers every acceptance step and exits non-zero on any difference:

```sh
bash .claude/skills/verify-kame/drive.sh
```

It picks a free port and a temp dir, runs test, palette validation, build, start, curl and headless Chrome checks (needs Chrome, `CHROME` overrides the path), the scenarios, compare and recycling UI scripts and a docker image build, then stops what it started. The Tanuki adapter has its own drive, `drive-tanuki.sh` (run `npm run build` first). Proof files go to `$YAGURA_EVIDENCE` when set, otherwise the temp dir. The working-state autosave has `drive-working-state.sh`. The ecosystem bar, tanuki UI and working-state UI have `drive-ecosystem.sh`, `drive-tanuki-ui.sh` and `drive-working-state-ui.sh`. `drive.sh` stops at the palette step (exit 2, `validator not found`) unless the dataviz `validate_palette.js` is found: set `DATAVIZ_VALIDATOR=/path/to/validate_palette.js`. Feature pages: `features/kame.md`, `features/working-state-ui.md`.

## Browser

Open `http://localhost:$PORT/` in a browser. The page shows the heading `kame`. With a browser harness, assert the `h1` text equals `kame`.

## Evidence

Response bodies saved in `$YAGURA_EVIDENCE`: `health.json`, `index.html`, `favicon.svg`, the dumped pages (`default.html`, `offset-zero.html`, `changed.html`) and the scenarios JSON; `drive-tanuki.sh` adds `import.json`. Run drives through `yagura evidence run --page kame -- bash .claude/skills/verify-kame/drive.sh`.

## Cleanup

`drive.sh` traps EXIT, stops its server and deletes its temp dir. Evidence stays in `$YAGURA_EVIDENCE`.

## Palette validation

`bash .claude/skills/verify-kame/validate-palettes.sh` runs the dataviz validator over the series, split, compare and sensitivity palettes in light and dark. It exits non-zero on any FAIL or WARN and prints `ALL KAME PALETTES CLEAN` when clean (the script lists 10 validator runs, 5 palettes in light and dark; that count and the clean result were read from the script and never driven, because `validate_palette.js` could not be obtained). The validator is not part of this repo: it ships with the dataviz skill's `scripts/validate_palette.js`, and the script's search paths find nothing when that skill has no `scripts/` folder, so set `DATAVIZ_VALIDATOR` or the script exits 2. `drive.sh` runs it too. `src/client/palette.test.ts` pins the same contrast floors from `styles.css`.
