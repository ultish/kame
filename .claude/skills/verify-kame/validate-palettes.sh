#!/usr/bin/env bash
# Runs the dataviz validator over every kame chart palette. Exits non-zero on any FAIL or WARN.
set -uo pipefail
V=${DATAVIZ_VALIDATOR:-$(ls /private/tmp/claude-*/bundled-skills/*/*/dataviz/scripts/validate_palette.js ~/.claude/skills/dataviz/scripts/validate_palette.js 2>/dev/null | head -1)}
[ -f "$V" ] || { echo "validator not found: set DATAVIZ_VALIDATOR to the dataviz skill's scripts/validate_palette.js"; exit 2; }
rc=0
run() { echo "== $1"; out=$(node "$V" "${@:2}"); echo "$out"; echo "$out" | grep -qE '\[(FAIL|WARN)\]' && { echo "NOT CLEAN: $1"; rc=1; }; }
run "series with/without offset (light)" "#257de0,#d9540f" --mode light
run "series with/without offset (dark)" "#338ced,#e76624" --mode dark
run "split principal/interest (light)" "#009a7c,#6a4ce2" --mode light
run "split principal/interest (dark)" "#00a888,#9887ef" --mode dark
run "compare lines (light)" "#257de0,#d9540f,#1b8a5a,#8a4fd1,#b8890b,#c2336b" --mode light
run "compare lines (dark)" "#338ced,#e76624,#2fb37a,#a974e6,#c0912a,#e0558c" --mode dark
run "recycling balances home/investment/portfolio (light)" "#257de0,#d9540f,#1b8a5a" --mode light
run "recycling balances home/investment/portfolio (dark)" "#338ced,#e76624,#2fb37a" --mode dark
run "sensitivity ramp (light)" "#84b9f3,#519ced,#2370cd,#1757ac,#0e3d7e" --ordinal --mode light
run "sensitivity ramp (dark)" "#1757ac,#2370cd,#6aabf1,#9dc8f7,#cce3fd" --ordinal --mode dark
[ $rc -eq 0 ] && echo "ALL KAME PALETTES CLEAN"
exit $rc
