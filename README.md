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

The top bar links to risu, tanuki and kame. risu and tanuki get an up/down dot; kame, the app you are on, is a highlighted plain link with no dot. `GET /api/ecosystem-status` probes each sibling's `/api/health` (1.5s timeout, read-only) and returns `{"risu":"up|down","tanuki":"up|down"}`. Links stay on `http://<app>.hana-server`. Probes default to hana's local addresses, `http://127.0.0.1:8788` (risu) and `http://127.0.0.1:8790` (tanuki), because the `*.hana-server` names do not resolve inside the container; override with `ECOSYSTEM_RISU_URL` and `ECOSYSTEM_TANUKI_URL`. kame itself listens on 8791 on hana (verified against the real deployment: 127.0.0.1:8788, :8790 and :8791 each answer `/api/health` 200).
