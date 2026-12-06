# kame

## Sub-features

- `npm test` runs vitest and passes, including the loan engine tests in `src/engine/engine.test.ts` (known 500000 at 6% over 30 years loan, offset vs no offset, offset zero and offset >= balance, weekly/fortnightly/monthly payoff to exactly zero, offset contributions).
- `npm run build` produces `dist/`.
- `npm start` serves the built client at `/` (run `npm run build` first).
- `GET /api/health` returns 200 with JSON.
- `/` renders the main page: a form (principal, rate, term, frequency, offset balance, added to the offset each repayment), the hero chart (`svg` with `data-series="with-offset"`, `"without-offset"` and `"gap"`, two labelled axes, tooltip on hover or arrow keys, light and dark via `prefers-color-scheme`) and three headline cards (`data-card="payoff-date"`, `"years-saved"`, `"interest-saved"`) that equal the engine summary for the same inputs.
- Below the hero chart, `svg[data-split="with-offset"]` and `svg[data-split="without-offset"]` are stacked columns per calendar year (`data-part="interest"` / `"principal"` rects). Their `data-total-interest` equals the engine's total interest for that run and `data-total-principal` equals the loan amount, and the visible totals match.
- The sensitivity chart is a heatmap of `[data-sens-cell]` cells (`data-balance`, `data-contribution`, `data-payoff` ISO date): starting offset balance by amount added each repayment. A higher balance never has a later `data-payoff`. Both charts re-render from the form inputs.
- Changing the offset balance updates chart and cards. `/?offsetStart=0` preloads offset 0: gap and savings are zero (`0.0 yrs`, `$0`).
- Scenarios API: `POST /api/scenarios` with `{name, inputs}` returns 201 and `{id, name, inputs, createdAt, updatedAt}`. `GET /api/scenarios` lists them, `GET|PUT|DELETE /api/scenarios/:id` read, replace (200) and remove (204). Unknown ids return 404, bad bodies 400. Scenarios survive a server restart (sqlite).
- Scenario controls on `/`: a name field (`data-scenario="name"`), `save` button, a picker (`select`) of saved scenarios and a `load` button. Saving the form then loading it after a page reload restores the six fields, chart and cards.
- Compare scenarios: below the scenario controls, one checkbox per saved scenario (`data-compare-pick="<name>"`). With two or more ticked, one `path[data-compare-line="<name>"]` balance line per scenario, a legend entry (`data-compare-legend`) each, and a table row (`data-compare-row`) whose `data-cell="payoff"`, `"interest"` and `"saved"` cells equal the engine's with-offset payoff date, total interest and interest saved for that scenario's inputs. With fewer than two ticked there are no lines.
- Debt recycling layer: `simulateLoan({..., recycling: {amountPerPeriod, investmentReturn, taxRate}})` moves the amount from the home loan into a deductible investment loan each repayment, invests it, and refunds `taxRate` of the investment loan's interest against the home loan. Omitting `recycling` leaves results identical (no extra keys). In the UI a checkbox `[data-recycling="toggle"]` (default off) reveals three fields and switches the hero chart (`figure.chart[data-chart-mode]` `plain` or `recycling`), cards and lines to the recycled result, adding `data-card="portfolio"` and `"tax-refunds"`. Toggling off restores the original chart exactly. With the toggle on, `[data-recycling-charts]` adds three figures `[data-rc-chart]` `balances` (home loan, investment loan, portfolio), `flows` (investment loan interest charged and amount drawn each repayment) and `net` (portfolio minus investment loan plus cumulative tax refunds, against a dashed no-recycling baseline of 0), seven `[data-rc-series]` paths in all, each with a table view, plus cards `data-card="investment-interest"` and `"net-position"`; all equal the engine's recycling results. With the toggle off none of these exist. A tanuki strategy picked via `Use recycling` then toggled on drives the same charts (`ui-tanuki.mjs` checks this).
- Working state API: `GET /api/working-state` is 404 until a `PUT {inputs, recycling:{on,amountPerPeriod,investmentReturn,taxRate}, strategy}` stores it (200, echoed back); `GET` then returns the same body, `DELETE` returns 204 and clears it without touching `/api/scenarios`, and bad bodies return 400. Covered by `src/server/app.test.ts`; the UI side is page `working-state-ui`.
- Brand: `/` has a `header` holding a turtle icon (`img[data-brand="turtle"]`, `/favicon.svg`) and the `h1` `kame`. `index.html` links `<link rel="icon" type="image/svg+xml" href="/favicon.svg">` and `GET /favicon.svg` returns 200 `image/svg+xml`.
- Deploy: `Containerfile`, `deploy/kame.container` (Quadlet, volume `~/kame-data:/data`, `KAME_DB=/data/kame.db`, port 8791), `deploy/Caddyfile.snippet`, `scripts/deploy-hana.sh`, `docs/hana-server.md`. `docker build -f Containerfile .` succeeds and the container answers `/api/health` with the db on the mounted volume. Nothing is deployed by the drive.
- Tanuki adapter: `GET /api/tanuki/status` returns 200 `{"available":false}` with `TANUKI_URL` unset or tanuki unreachable, `{"available":true}` when a stub tanuki answers. `GET /api/tanuki/import` returns kame-shaped `inputs` (principal, ratePct, termYears, frequency, offsetStart, offsetContribution), `repayment` `{amount, frequency}` and `strategies` from the stub's finances and strategies, or 503 `{"available":false}` when down, with `/api/health` and `/api/scenarios` unaffected. Documented in `docs/tanuki-adapter.md`.
- Tanuki import in the UI: `GET /api/tanuki/status` is read on load. With `available:false` there is no enabled `[data-tanuki="import"]` control, no error, and the six manual fields drive chart and cards as before. With a stub available, clicking `[data-tanuki="import"]` fills principal, rate, term, frequency, offset balance and contribution from `/api/tanuki/import`, and chart and cards equal `buildView` for those inputs. Imported strategies are listed read-only (`[data-tanuki-strategy="<id>"]`, each with a `button`); picking one with `isDebtRecycling` pre-fills the recycling fields (amount per repayment = `debtRecycledAmount` / (`horizonYears` x periods per year)) and leaves `[data-recycling="toggle"]` unticked. Return and tax rate are not in tanuki and keep their values.
- Ecosystem bar: `/` has a `nav.ecosystem-nav` above the hero chart: brand `hana`, links to `http://risu.hana-server`, `http://tanuki.hana-server` and `http://kame.hana-server`. risu and tanuki each have a `.dot[data-app][data-status]` (`up`, `down`, or `unknown` before the first poll). kame has no dot: it is the `aria-current="page"` link, highlighted. `GET /api/ecosystem-status` probes each sibling's `/api/health` with a 1.5s timeout and returns `{"risu":"up|down","tanuki":"up|down"}` (no kame key); the bar polls it every 30s. Probe URLs: `ECOSYSTEM_RISU_URL`, `TANUKI_URL` (alias `ECOSYSTEM_TANUKI_URL`; the same value feeds Import from tanuki), defaulting to hana's local `http://127.0.0.1:8788` and `http://127.0.0.1:8790` (the `*.hana-server` names do not resolve inside the container; links keep those names). kame's own `/api/health` returns 200 `{"status":"ok","db":"ok"}` on port 8791. A down sibling never affects other routes. `bash .claude/skills/verify-kame/drive-ecosystem.sh` (needs Chrome) starts two stub siblings, stops one and checks the bar at 1100px and 360px wide (no kame dot, highlighted kame link, no horizontal overflow, bar above chart). On the deployed app: `ssh jimmy@hana-server 'curl -fsS http://127.0.0.1:8791/api/ecosystem-status'` returns both `up` while risu and tanuki run.

## How to get to it (user POV)

Run `npm start`, then open `http://localhost:$PORT/` in a browser. The page heading reads `kame`.

## Driving it with curl

```sh
bash .claude/skills/verify-kame/drive.sh
```

Tanuki adapter alone: `bash .claude/skills/verify-kame/drive-tanuki.sh` (needs `npm run build` first; starts a stub tanuki and three kame servers, with `TANUKI_URL` unset, dead and live).

Tanuki UI alone: `bash .claude/skills/verify-kame/drive-tanuki-ui.sh` (builds, starts a stub tanuki plus a kame with tanuki dead and one with it live, drives Chrome over CDP against both with `ui-tanuki.mjs`).

Steps it runs, with what each returns (drive.sh needs headless Chrome, set `CHROME` if not found, and docker):

1. `npm test` exits 0 and vitest reports passed tests.
2. `npm run build` exits 0 and creates `dist/client/index.html`.
3. `npm start` with `PORT=<free>` and `KAME_DB=<tmp>/kame.db` serves the app.
4. `curl -f /api/health` returns 200, `Content-Type: application/json`, body `{"status":"ok","db":"ok"}`.
5. `curl -f /` returns HTML containing `<title>kame</title>` and the built client script tag. The `h1` text `kame` is rendered by React, so confirm it in a browser.
6. Headless Chrome loads `/` and `/?offsetStart=0`, dumps the DOM, and the script checks the three series elements exist once each and each card text equals the engine's value for the same inputs (bundled from `src/client/model.ts`). With offset 0 the cards read `0.0 yrs` and `$0`.
7. The drive also checks both charts' `data-*` totals and cell dates against `paymentSplit` and `sensitivityGrid` for the default, `offsetStart=0` and a changed-inputs URL, and that the changed page differs from the default.
8. `/api/scenarios` is empty, a POST shows in the list, survives a server restart, PUT updates, DELETE returns 204, and unknown ids return 404 on GET, PUT and DELETE.
9. Headless Chrome (driven over the DevTools protocol by `ui-scenarios.mjs`) edits the form, saves a scenario, reloads to the defaults, loads the scenario and sees identical fields, cards and three chart series.
10. Headless Chrome (`ui-compare.mjs`) creates three scenarios over the API, ticks them one at a time (0 lines for one, 2 for two, 3 for three), checks legend and table cells equal `compareScenarios` (bundled from `src/client/compareModel.ts`), and that unticking drops a line.
11. Headless Chrome (`ui-recycling.mjs`) loads `/`, sees `plain` mode matching the engine, ticks the toggle, sees `recycling` mode with payoff, portfolio and tax-refund cards equal to `buildView(DEFAULT_INPUTS, DEFAULT_RECYCLING)` and a different hero path, checks the three recycling charts and two new cards (absent while off), then unticks and sees the original chart restored.
12. Deploy artefacts exist, the Quadlet mounts a volume for sqlite, `docker build -f Containerfile` succeeds, and the container (run with a temp volume and a free port) returns the health body, `/favicon.svg`, and creates `kame.db` on the volume. Needs docker.

## Gotchas

- Needs Node 20+ and a native build of better-sqlite3 (prebuilt binaries cover common platforms).
- `/` is the built client, so run `npm run build` before `npm start`.
