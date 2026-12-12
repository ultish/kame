# working-state-ui

## Sub-features

- The server keeps one working state in sqlite, separate from named scenarios: `GET /api/working-state` returns 404 `{"error":"not found"}` when none is stored, `PUT {version:1, state:{inputs, recycleOn, recycle, strategy}}` stores it (see `kame.md`), `DELETE` clears it (204) and leaves `/api/scenarios` untouched. Bad bodies return 400.
- The page keeps `main` hidden (`data-restoring`) until the saved state has been fetched (no flash of defaults) and falls back to the defaults on 404. An explicit `?principal=...` style query parameter still overrides the saved value.
- Changing a form field autosaves after a 400ms debounce, not per keystroke. Clicking `[data-tanuki="import"]` and picking a strategy (`Use recycling`) save at once.
- After a reload the six inputs, `[data-recycling="toggle"]`, the recycling fields and the picked strategy (`[data-tanuki-picked]`, shows its label) are restored.
- `[data-working-state="reset"]` ("Reset to defaults") restores the default inputs, turns recycling off, clears the picked strategy, and deletes the stored state; a reload shows defaults.

## Driving it

```sh
bash .claude/skills/verify-kame/drive-working-state-ui.sh
```

Needs Chrome (`CHROME` overrides). It builds, starts a stub tanuki and kame on free ports with a temp DB, and `ui-working-state.mjs` checks, exiting non-zero on any difference:

1. `GET /api/working-state` is 404 on a fresh DB; the page shows the default principal 500000.
2. Three quick edits of principal: 210ms after the last keystroke nothing is stored yet; after 1.2s the stored `inputs.principal` is 650000; a reload shows 650000.
3. Import from tanuki: within 200ms the stored state has principal 600000 and term 25. Picking the strategy: within 200ms the stored `strategy.id` is `abc`.
4. Tick the recycling toggle, wait, reload: principal 600000, term 25, offset 50000, toggle ticked, amount 2500, picked strategy label `Recycle 60k` shown.
5. Click Reset to defaults: the stored state is gone (404), fields are back to 500000 / 30 years, toggle unticked; after a reload the defaults remain and nothing is re-saved.
6. Every numeric field: focus it, clear it. It stays empty (no snap to 0), the cards and charts stay up with no error, and any stored state has no empty or NaN value. Type a new number without entering 0 first and blur: it holds. Clearing then blurring returns to the last valid number. An empty or invalid entry means the last valid value.

Server round-trip (PUT then GET, 404 when empty, DELETE, scenarios untouched) is covered by `src/server/app.test.ts` under `npm test`.
