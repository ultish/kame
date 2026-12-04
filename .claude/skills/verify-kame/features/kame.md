# kame skeleton

## Sub-features

- `npm test` runs vitest and passes, including the loan engine tests in `src/engine/engine.test.ts` (known 500000 at 6% over 30 years loan, offset vs no offset, offset zero and offset >= balance, weekly/fortnightly/monthly payoff to exactly zero, offset contributions).
- `npm run build` produces `dist/`.
- `npm start` serves the placeholder page at `/`.
- `GET /api/health` returns 200 with JSON.

## How to get to it (user POV)

Run `npm start`, then open `http://localhost:$PORT/` in a browser. The page heading reads `kame`.

## Driving it with curl

```sh
bash .claude/skills/verify-kame/drive.sh
```

Steps it runs, with what each returns:

1. `npm test` exits 0 and vitest reports passed tests.
2. `npm run build` exits 0 and creates `dist/client/index.html`.
3. `npm start` with `PORT=<free>` and `KAME_DB=<tmp>/kame.db` serves the app.
4. `curl -f /api/health` returns 200, `Content-Type: application/json`, body `{"status":"ok","db":"ok"}`.
5. `curl -f /` returns HTML containing `<title>kame</title>` and the built client script tag. The `h1` text `kame` is rendered by React, so confirm it in a browser.

## Gotchas

- Needs Node 20+ and a native build of better-sqlite3 (prebuilt binaries cover common platforms).
- `/` is the built client, so run `npm run build` before `npm start`.
