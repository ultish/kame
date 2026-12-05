# kame

Mortgage and offset account simulator web app

## Commands

- `npm install` installs dependencies.
- `npm test` runs vitest.
- `npm run build` typechecks, builds the client to `dist/client` and bundles the server to `dist/server`.
- `npm start` serves the app. Env: `PORT` (default 3000), `KAME_DB` (sqlite file, default `./kame.db`).
- `npm run dev` runs the Vite dev server (proxies `/api` to port 3000).

`src/engine` is pure and shared by client and server. See `.claude/skills/verify-kame` for verification.

## Ecosystem bar

The top bar links to risu, tanuki and kame and shows an up/down dot per app. `GET /api/ecosystem-status` probes each app's `/api/health` (1.5s timeout, read-only). Set `ECOSYSTEM_RISU_URL`, `ECOSYSTEM_TANUKI_URL` and `ECOSYSTEM_KAME_URL` to override the defaults `http://<app>.hana-server`. On hana use `http://127.0.0.1:<port>`.
