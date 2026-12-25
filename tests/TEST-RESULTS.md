# Test Results — Live run vs deployed app

## ✅ RETEST 2026-06-08 (second run): bug FIXED, full E2E passed
The skill-level rename bug below is **resolved** on the current deploy. Repro re-run in session "Bug Retest Run": added level, renamed to "QA Pro / QP", saved — the Add Player picker now shows **"QA Pro"** correctly. (The picker now renders full level names, e.g. "Intermediate Low" instead of "Int Low" — your spec's assertions on short labels like `Int Mid` may need updating.)

Full end-to-end run after the fix — all steps passed:
1. Create session (2 courts) ✅
2. Add 6 players; QA Dan/Eve/Finn assigned the custom **QA Pro** level (QP badge shows in roster + Build Next Game) ✅
3. Build Next Game → 4/4 picked → Next: Teams → Auto-Pair (correctly balanced Σ14 vs Σ8 with the value-10 QP player) → Queue Game → Queue · 1 ✅
4. Start Next → chooser → Start → Court 1 in play, Queue · 0 ✅
5. End Game → players show "1 game" + green 0m wait-time dot ✅
6. End Session → summary correctly counts 6 players / 1 game → ENDED on home ✅

---

## Previous run (first run, before fix)
**Date:** 2026-06-08 · **Target:** https://badmintonq.netlify.app/ · **Method:** spec scenarios from `smash-queue.spec.mjs` executed manually in Chrome (sandbox cannot reach Netlify/Supabase, so `npm test` must run on a local machine)

| # | Spec test | Result |
|---|-----------|--------|
| 1 | adds players to the roster | ✅ PASS — 6 players added, header shows "6 players" |
| 2 | skill levels: add + edit, appears in picker | ❌ **FAIL — BUG** (see below) |
| 3 | skill levels: remove a level | ✅ PASS — row removed, level gone from picker |
| 4 | Start Next opens chooser and starts group | ✅ PASS — chooser shows NEXT UP group; Start → Queue · 0, Court 1 "In play" |
| — | End Session cleanup (afterAll) | ✅ PASS — summary saved, session marked ENDED |

## Bug found (Test 2)
**Renamed skill level doesn't propagate to the Add Player picker.**

Repro: Settings → Skill Levels → Add Level → rename "New Level" to "QA Pro" (abbrev "QP") → Save Levels ("✓ Saved") → close.
- Expected: picker shows a "QA Pro" chip.
- Actual: picker chip still reads **"New Level"** — even after a full page reload. Reopening Settings shows "QA Pro / QP" correctly persisted.
- So: persistence is fine; the picker renders a stale/different name field. Level **removal** propagates correctly, only rename does not.
- The spec assertion `getByRole('button', { name: 'QA Pro' })` fails on the deployed build.

## Notes
- Verified the full flow the spec depends on: create session → roster → Build Next Game (4/4 → Next: Teams → Auto-Pair → Queue Game) → Start Next → in play.
- Test session "PW Test Live Run" was ended via End & Save Summary (shows ENDED on home screen); you may want to delete the card.
