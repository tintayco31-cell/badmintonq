# Smash Queue — Tests

Two layers:

1. **`smash-queue.spec.mjs`** — automated Playwright end-to-end test for the core
   flow + the two recent features (Start Next **group chooser** and **configurable
   skill levels**).
2. **`TEST-PLAN.md`** — full manual / agent QA checklist covering every feature.

---

## What it does / needs

The app is a single static `index.html` that pulls React + Babel + Supabase from
CDNs and talks to a **live Supabase project**. So the tests:

- need **internet access**,
- serve the project root over http (started automatically — `file://` breaks the
  import map),
- create **real sessions** in the configured Supabase project and **clean them up**
  at the end of the run via "End Session" (which deletes the row). Stragglers from a
  crashed run are swept by `db/maintenance.sql` (30-day TTL).

Requires `python3` (used to serve the folder) and Node 18+.

## Run it

```bash
cd tests
npm run setup        # installs @playwright/test + the Chromium browser (first time only)
npm test             # headless
npm run test:headed  # watch it drive a real browser
npm run test:ui      # Playwright's interactive UI mode
npm run report       # open the HTML report after a run
```

The config (`playwright.config.mjs`) auto-starts a static server on
`http://localhost:4173` serving the parent folder, then loads `/index.html`.

## Running inside a Claude co-work / Claude Code session

Ask the agent to:

1. `cd tests && npm run setup` (once), then `npm test`.
2. Read the failure output / `playwright-report/` and `test-results/` (screenshots,
   video, trace on failure) to triage.
3. For anything not automated, walk the **TEST-PLAN.md** checklist by driving the
   browser and report pass/fail per item.

## Notes & gotchas

- **Selectors** lean on visible text / placeholders / aria-labels (e.g. "Start Next",
  "Save Levels", "Add Level", the modal "Close" button). If you rename those strings
  in `index.html`, update the spec.
- Tests run **serially against one session** (`test.describe.serial`) to keep
  Supabase churn low; order matters.
- First page load compiles ~190 KB of JSX in-browser, so the first assertions use
  long timeouts. A slow network can still trip them — bump timeouts in the config.
- These are **smoke/E2E** tests, not a substitute for the realtime/multi-device
  checks in the plan (those need two tabs/devices).
