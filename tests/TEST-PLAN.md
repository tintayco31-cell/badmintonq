# Smash Queue — Test Plan / QA Checklist

A feature-by-feature checklist you can run by hand or hand to a Claude co-work
agent to drive in the browser. Pair it with the automated `smash-queue.spec.mjs`
(see [README.md](README.md)) which covers the ⭐ items end-to-end.

Legend: ⭐ = covered by the automated spec · 🔁 = realtime/multi-device · 🧮 = logic

---

## 0. Boot & setup
- [ ] Open `index.html` (served over http). The landing page shows
      **"Run a tidy shuttle session."** — not the "Supabase setup needed" screen.
      (If you see the setup screen, the Supabase keys are placeholders.)

## 1. Create / join ⭐
- [ ] **Create session** → name it → **Create** → lands on the organizer board
      (Players | Courts | Queue columns).
- [ ] Header shows the session name, court count, and a session code.
- [ ] 🔁 Open `#play/<code>` in a second tab → player view loads the same session.

## 2. Players ⭐
- [ ] Add several players; each appears in the roster with a level badge.
- [ ] Header subtitle player count increments.
- [ ] Edit a player (pencil): rename + change level → persists.
- [ ] Remove a player → leaves any queue group / court they were on.

## 3. Configurable skill levels ⭐  (Settings → Skill Levels)
- [ ] **Add Level** → a new editable row appears (colour, name, badge, value).
- [ ] Edit name + short badge, pick a colour, set a value → **Save Levels** shows "Saved".
- [ ] Reopen **Add Player** → the new level is offered in the picker.
- [ ] Levels are **sorted by value** after saving (lowest → highest).
- [ ] **Remove** a level that no players use → it disappears after save.
- [ ] Remove a level that IS in use → those players are re-homed to the lowest
      level (no orphaned grey badge). Tooltip on ✕ warns how many players move.
- [ ] **Reset** restores the 9 built-in levels.
- [ ] 🔁 Custom levels show correctly in the player view (labels + colours).
- [ ] Keep at least one level — saving with zero is blocked with an error.

## 4. Queue building
- [ ] Queue rail **+ Add** → pick exactly 4 players → **Next: Teams**.
- [ ] **Auto-Pair (Balanced)** splits into Team A / B; Σ shows total skill value.
- [ ] Drag/tap to swap partners → **Queue Game** → group shows in the queue as "NEXT UP".
- [ ] Add a group with <4 players → it queues with a "Needs N" badge and can't start.

## 5. Start Next — group chooser ⭐  (the new behaviour)
- [ ] With ≥1 queued group, an empty court's **Start Next** button is enabled.
- [ ] Click **Start Next** → a **"Start a group on Court N"** modal opens listing
      every queued group with its lineup.
- [ ] A **ready** group (4 players, none on a court) has an active **Start** button.
- [ ] A **not-ready** group is dimmed with the reason ("Needs 1 more player" /
      "Waiting on <names> to finish"); players already on a court show a `C#` badge.
- [ ] Click **Start** on a chosen group → it lands on that court (timer starts,
      "In play"), and that group leaves the queue (count drops).
- [ ] With multiple queued groups, you can pick a **later** group, not just the first.
- [ ] **Pick Players** (next to Start Next) still opens the manual lineup picker.

## 6. Courts / game lifecycle
- [ ] Court shows the 2v2 lineup on the court SVG and a running timer.
- [ ] **Swap** substitutes a player without ending the game (timer keeps running).
- [ ] **End Game** clears the court; players' wait clocks reset; stats increment.
- [ ] Starting a lineup whose players are still on another court routes it to the
      **queue** automatically (instead of starting) and auto-starts when they free up.

## 7. Wait-time indicator 🧮  (Settings → Wait-Time)
- [ ] Change Amber/Red thresholds → save → dots recolour per the new thresholds.
- [ ] Queued players show a frozen "waited Xm ✓"; idle players show a live clock.

## 8. Shuttlecocks & costs
- [ ] Shuttlecock counter +/- updates the count.
- [ ] **End Session** → enter currency / court fee / shuttle cost → summary computes
      total + per-player correctly → **End & Save Summary**.
- [ ] After ending: session removed from Supabase; player links stop working; a
      local summary remains on the home screen (copy / duplicate).

## 9. Duplicate session
- [ ] Home → duplicate a recent session → roster **and custom levels** carry over;
      courts/queue start empty.

## 10. Realtime 🔁
- [ ] Edit on the organizer tab → player tab updates within ~1–2s (and vice-versa
      where the player can act).
- [ ] Two organizer tabs on the same session stay in sync.

---

### Cleanup
Tests/among manual runs create real rows in Supabase. End each test session, or
run `db/maintenance.sql` to delete sessions untouched for 30+ days.
