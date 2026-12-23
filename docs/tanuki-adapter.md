# Tanuki adapter

kame is standalone. Tanuki is an optional, read-only data source reached through `TanukiAdapter` (`src/server/tanuki.ts`). Nothing in kame requires it.

## Config

- `TANUKI_URL`: base URL, e.g. `http://127.0.0.1:8790`. Unset means tanuki is unavailable. The same value feeds the nav bar's tanuki status dot, so import and dot cannot drift. `ECOSYSTEM_TANUKI_URL` is accepted as an alias when `TANUKI_URL` is unset.
- `TANUKI_API_TOKEN`: optional, sent as `Authorization: Bearer`. Never commit it.
- Requests time out after 2 seconds. Only `GET` is used.

## Endpoints

- `GET /api/tanuki/status` always returns 200 `{available: true|false}`. It probes tanuki's `/api/health`.
- `GET /api/tanuki/import` returns 200 `{available: true, inputs, repayment, strategies}`, or 503 `{available: false}` when tanuki is unset, unreachable, non-2xx, a `version` other than 1, or malformed. Other kame routes are unaffected.

## Assumed shapes (from tanuki docs/kame-integration.md, still in progress)

All mapping lives in `mapFinances` and `mapStrategies`.

- `GET /api/v1/finances` -> `{version:1, loan:{balance, annualRate (decimal), offsetBalance, remainingYears}}`.
  - `principal` = `balance`; `ratePct` = `annualRate * 100`; `termYears` = `remainingYears`; `offsetStart` = `offsetBalance`.
  - `frequency` is `monthly`: tanuki does not store the repayment frequency (its `payCycle` is the pay cycle, not the loan's).
  - `repayment.amount` is computed (standard amortisation, rounded to cents), as tanuki gives no repayment figure.
  - `offsetContribution` is `0`: tanuki has no such field. The user sets it in kame.
- `GET /api/v1/strategies` -> `{version:1, strategies:[{id, label, startDate, horizonYears, allocation, debtRecycledAmount, targets.final.netWealth}]}`.
  - `isDebtRecycling` = `debtRecycledAmount > 0`. kame only displays these; tanuki owns them.
