# kame

Mortgage and offset account simulator web app

## Commands

- `npm install` installs dependencies.
- `npm test` runs vitest.
- `npm run build` typechecks, builds the client to `dist/client` and bundles the server to `dist/server`.
- `npm start` serves the app. Env: `PORT` (default 3000), `KAME_DB` (sqlite file, default `./kame.db`).
- `npm run dev` runs the Vite dev server (proxies `/api` to port 3000).

`src/engine` is pure and shared by client and server. See `.claude/skills/verify-kame` for verification.
