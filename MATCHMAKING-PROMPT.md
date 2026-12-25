# Task: upgrade the Smart Recommendation logic in Smash Queue

Replace the algorithm behind the existing **Use Smart Recommendation** button with a
weighted, fairness-first matchmaking engine. This is a logic-only change.

Read the code named below before editing. Line numbers are approximate; search by name.
Start with a brief summary of your approach, then implement it.

## Scope

- Do not add, remove or restyle any UI: no new components, text, layout or CSS.
- Do not refactor unrelated code.
- Do not change the database, `db/schema.sql` or the saved session structure.
  Every field needed already exists.
- Do not add dependencies or a build step to the app.
- Doubles only. The app has no singles format, so do not add one.

## How the app works

- The whole app is `index.html`: React 18 and JSX compiled in the browser by Babel.
- There is no backend or API layer. Each session is one JSON object in the Supabase
  `sessions` table, changed only through `updateSession()`.

| What | Where |
|---|---|
| Skill levels | `DEFAULT_LEVELS`, `setActiveLevels()`, `getLevel(id)` (~line 66). `session.levels` overrides the defaults. Each level has a numeric `value`; `player.level` stores the level **id** |
| Player | `addPlayer()` (~1299): `id, name, level, gamesPlayed, lastGameEndedAt, queuedAt, joinedAt, checkInAt, checkedOutAt, status, partnered, opponents` |
| Player status | `idle`, `queued`, `playing`, `checked_out` |
| Courts and queue | `session.courts[].players`, `session.queue[].players`: arrays of player ids |
| Game completion | `endGame()` (~1420) updates `gamesPlayed`, `lastGameEndedAt`, `partnered`, `opponents` and `matchHistory` |
| Team split | `autoPairTeams()` (~2381): strongest + weakest vs the middle two. This already gives the smallest possible team difference, so keep it unchanged |
| Current recommendation | `RecommendModal` (~2388): the `scored` list and the `recommended` useMemo (~2501) |

## What to build

Add one block of plain JavaScript (no JSX, React, Supabase, or reads of the global
`LEVELS`) just above `RecommendModal`, between these exact markers:

```js
// === MATCHMAKING ENGINE START ===
// === MATCHMAKING ENGINE END ===
```

Pass in everything the functions need, including `now` and the levels, so they can be
tested outside the browser. Never mutate the inputs.

### 1. Configuration

```js
const MATCHMAKING_CONFIG = {
  weights: { wait: 30, games: 30, skill: 20, balance: 20 }, // must total 100
  defaultRange: { below: 1, above: 1 },
  rangeOverrides: {           // keyed by numeric level value
    1: { below: 0, above: 2 },
    2: { below: 1, above: 2 },
    3: { below: 2, above: 2 },
    9: { below: 2, above: 0 },
  },
  maxCandidates: 20,
  maxResults: 5,
};
```

If custom weights do not total 100, scale them so they do. If they are invalid or
total zero, use the defaults.

### 2. Skill compatibility

- `getCompatibleLevels(value, levels, config)` returns the configured levels whose
  value falls within that level's range. Expected results when levels 1–13 exist:

| Level | Compatible with |
|---|---|
| 1 | 1, 2, 3 |
| 2 | 1, 2, 3, 4 |
| 3 | 1, 2, 3, 4, 5 |
| 4 | 3, 4, 5 |
| 5 | 4, 5, 6 |
| 6 | 5, 6, 7 |
| 7 | 6, 7, 8 |
| 8 | 7, 8, 9 |
| 9 | 7, 8, 9 |
| 10 | 9, 10, 11 |
| 11 | 10, 11, 12 |
| 12 | 11, 12, 13 |

- The table is not symmetrical (3 lists 5, but 5 does not list 3). Treat two players as
  compatible if **either** level lists the other.
- A group is compatible only if all six pairs in it are compatible.
- Do not hardcode level names or a maximum level. Handle gaps, duplicate values and
  decimals by comparing numeric values. If a player's level id is unknown, use the first
  configured level, as `getLevel()` does. Treat a non-numeric value as 0.

### 3. Eligible players

Exclude checked-out players. Keep players who are idle, playing, or queued eligible so
the recommendation can include active players when needed. Determine status from both
the player's `status` and the actual `courts` and `queue` arrays; being on a court takes
precedence over queue membership.

Prioritize statuses in this order: idle, playing, queued. For `target.mode === 'editCourt'`,
exclude players who are on a different court so a recommendation cannot put them in two
games at once; players on the court being edited remain eligible.

### 4. Scores (each 0–100)

**Waiting time.** Playing players have 0 wait. For queued players, stop the clock at
`queuedAt`; for idle players, use the current time. Count from `lastGameEndedAt`, or if
the player has not played, from `checkInAt`, then `joinedAt`, otherwise 0. For a player
on the court being edited, use 0. Never go below 0.
Score = `wait / longest wait among eligible players × 100`, or 100 if every wait is 0.

**Games played.** Score = `(most − player's games) / (most − fewest) × 100` among
eligible players, or 100 if all are equal. Treat a missing `gamesPlayed` as 0.

**Skill compatibility.** Average over the six pairs, where `d` is the level difference:
compatible pair = `max(0, 100 − 10d)`; incompatible pair = `max(0, 60 − 20d)`.

**Team balance.** Split with `autoPairTeams()`, or the same rule using the passed-in
levels. Score = `max(0, 100 − 25 × |Team A total − Team B total|)`.

**Final score.** Use the average waiting and games scores of all four players:

`final = wait × 0.30 + games × 0.30 + skill × 0.20 + balance × 0.20`

Take the weights from the config and keep the result between 0 and 100.

### 5. Building and ranking groups

`recommendMatches({ players, courts, queue, levels, target, now, config })` returns a
ranked array of `{ playerIds, teams, score, breakdown, compatible }`.

1. **Rank players.** Status priority comes first: idle, playing, then queued. Within each
   status, players with zero games come first, then sort by the average of their waiting
   and games scores (using the configured weights), longest wait, earliest check-in, and id.
2. **Guarantee the first player a place.** Every group must include the top-ranked
   player. The current code does this too, and it keeps skill balance from overriding
   fair rotation.
3. **Generate groups of four.** First keep players compatible with the top player, then
   limit the pool to `maxCandidates` including that player, then try every combination.
4. **Prefer compatible groups.** If there are none, generate groups from the full ranked
   pool, mark them `compatible: false`, and let the skill score penalise them. This stops
   a player with an unusual level from waiting forever.
5. **Sort groups** by fewest queued players, then fewest playing players, then score
   rounded to a whole number, fewest previous partnerships (sum of `partnered` counts
   across all six pairs), exact score, and sorted ids. Results must be the same every
   time for the same input.
6. Return at most `maxResults`, with no duplicate groups. Alternatives may share players
   because the organizer only uses one.
7. With fewer than four eligible players, return `[]` without throwing.

### 6. Connect it to the app

- In `RecommendModal`, replace only the body of the `recommended` useMemo. It must still
  produce an array of player ids: the first result's `playerIds`, or the ids of all
  eligible players if there are fewer than four.
- Pass `session.levels` when it is non-empty, otherwise `DEFAULT_LEVELS`.
- Recalculate when `session.players`, `session.courts`, `session.queue`,
  `session.levels` or `target` changes. This covers check-ins, check-outs, finished
  games and level edits, because they all change the session. Do not store
  recommendations in the session or add timers.
- Do not replace the organizer's current selection when the recommendation changes.
- Leave `scored` as it is, because the player list uses it for order and wait times.
- Do not change manual picking, `autoAssignQueuedGames()`, `startNextOnCourt()`,
  `startGameOnCourt()`, `endGame()` or `autoPairTeams()`.

## Tests

Create `tests/matchmaking.unit.mjs` using Node's built-in `node:test` and
`node:assert`. Read `../index.html`, extract the code between the markers and import it
as a module, so the tests run the real code. Add this script to `tests/package.json`:

`"test:unit": "node --test matchmaking.unit.mjs"`

Do not name the file `.test.mjs` or `.spec.mjs`, or Playwright will run it too.

Cover:

- [ ] Every row of the compatibility table, including levels 10–12
- [ ] Pairs listed in only one direction (3 and 5), gaps, duplicates and invalid values
- [ ] Longer wait ranks higher when games are equal
- [ ] Fewer games ranks higher when waits are equal; zero games ranks first
- [ ] The top-ranked player is in every result
- [ ] Compatible groups are chosen when available; the fallback works when they are not
- [ ] Teams have the smallest possible skill difference
- [ ] Default weights total 100; custom weights are handled
- [ ] All scores stay between 0 and 100, including when all players are identical
- [ ] Playing, queued and checked-out players are excluded; both edit exceptions work
- [ ] No duplicate groups or repeated players within a group
- [ ] 0–3 eligible players do not cause an error
- [ ] Results change after a check-in, check-out, finished game or level change
- [ ] Inputs are not mutated, and the same input gives the same result
- [ ] 100 eligible players complete in under one second

Run `cd tests && npm run test:unit` and fix any failures.

**Do not run `npm test`, create sessions or end sessions without asking me first.**
They write to the live Supabase database.

## When finished

Summarize the files changed, test results, anything you could not verify, and any place
where you departed from this prompt. Do not commit or deploy.
