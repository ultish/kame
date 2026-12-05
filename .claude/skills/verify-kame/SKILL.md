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

It picks a free port and a temp dir, runs test, build, start, curl checks, then stops the server. Proof files go to `$YAGURA_EVIDENCE` when set, otherwise the temp dir. Feature pages: `features/kame.md`.

## Browser

Open `http://localhost:$PORT/` in a browser. The page shows the heading `kame`. With a browser harness, assert the `h1` text equals `kame`.

## Evidence

Response bodies of `/` and `/api/health`, saved as `health.json` and `index.html` in `$YAGURA_EVIDENCE`. Run drives through `yagura evidence run --page kame -- bash .claude/skills/verify-kame/drive.sh`.

## Cleanup

`drive.sh` traps EXIT, stops its server and deletes its temp dir. Evidence stays in `$YAGURA_EVIDENCE`.

## Palette validation

`bash .claude/skills/verify-kame/validate-palettes.sh` runs the dataviz validator over the series, split, compare and sensitivity palettes in light and dark. It exits non-zero on any FAIL or WARN and prints `ALL KAME PALETTES CLEAN` when clean (last clean run: all 8 palettes, no warnings). `drive.sh` runs it too. `src/client/palette.test.ts` pins the same contrast floors from `styles.css`.
