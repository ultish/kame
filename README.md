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

The top bar links to risu, tanuki and kame. risu and tanuki get an up/down dot; kame, the app you are on, is a highlighted plain link with no dot. `GET /api/ecosystem-status` probes each sibling's `/api/health` (1.5s timeout, read-only) and returns `{"risu":"up|down","tanuki":"up|down"}`. Links stay on `http://<app>.hana-server`. Probes default to `http://127.0.0.1:8788` (risu) and `http://127.0.0.1:8790` (tanuki); override with `ECOSYSTEM_RISU_URL` and `TANUKI_URL` (`ECOSYSTEM_TANUKI_URL` still works as an alias). `TANUKI_URL` is also what Import from tanuki reads, so one setting serves both. If tanuki sets `TANUKI_API_TOKEN`, set the same value for kame and keep it out of git (see `docs/tanuki-adapter.md`).
