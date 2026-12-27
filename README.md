# Smash Queue — Deployment Package

Static HTML front-end + Supabase (Postgres + realtime) back-end, deployed from Git
with Netlify. Production deploys apply pending Supabase migrations before publishing.

```
SMASH-QUEUE-DEPLOY/
├── index.html             ← Front-end (drop on any static host)
├── netlify.toml           ← Netlify build and deploy configuration
├── scripts/               ← Static build and production migration scripts
├── supabase/
│   ├── config.toml
│   └── migrations/        ← Versioned database changes
├── db/
│   ├── schema.sql         ← Run once to provision the database
│   └── maintenance.sql    ← Optional cleanup queries
└── README.md              ← this file
```

There is no separate back-end process. Supabase hosts the database, REST API, and
realtime channels — the front-end talks to it directly with the public anon key.

---

## 1. Database and migrations

1. Create a free project at [supabase.com](https://supabase.com). Pick the region nearest your players, save the DB password somewhere safe (you won't need it for the app), wait ~2 min for provisioning.
2. For a new project, open **SQL Editor → New query**, paste [`db/schema.sql`](db/schema.sql), and click **Run**. Existing projects can keep their current table and data.
3. That's it — one `sessions` table, four open-access RLS policies, and the realtime publication.

> **Why JSONB?** The whole session (players, courts, queue, partner & opponent
> history, wait-time tracking, shuttlecock count, team assignments, end-of-session
> summary metadata) lives in one `data` column. Front-end feature additions never
> require a DB migration.

> **Access warning:** the current RLS policies are open to all clients: anyone who
> can reach the app can read, edit, or delete any session row. The anon key is
> intentionally public, so these policies do not protect session data from other
> users. Use this only for a trusted club until authentication and owner-scoped
> policies are implemented.

The setup SQL is idempotent. The current app keeps session state in one JSONB column,
so the recent queue, attendance, cost, history, and matchmaking features do not need
new database columns. Future database changes must be added as timestamped SQL files
under `supabase/migrations/`; production deploys apply pending migrations with the
Supabase CLI. The initial migration is safe for an existing table and preserves rows;
it adds the default policies only when the `sessions` table has no policies already.

## 2. Front-end (`index.html`)

Open `index.html` in a text editor. Near the top of the second `<script>` block:

```js
const SUPABASE_URL = 'YOUR_SUPABASE_URL';
const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY';
```

Paste the **Project URL** and **anon public** key from Supabase **Project Settings → API**.

> The anon key is public and is embedded in the front end. Never paste the
> `service_role` key; it bypasses RLS and must not ship to a browser.

### Test locally

Open `index.html` in your browser. Create a session, add players, then open the URL
with `#play/<sessionId>` in another tab/device — it should sync in real time. If you see
the "Supabase setup needed" screen, the credentials are still placeholders.

### Netlify Git deployment (automatic)

1. Push this folder to a Git repository and connect it to Netlify with the repository root as the base directory. [`netlify.toml`](netlify.toml) builds only `index.html` and [`_redirects`](_redirects) into `dist/`.
2. In Netlify **Site configuration → Environment variables**, add these variables to the **Production** deploy context only:
   - `SUPABASE_ACCESS_TOKEN` — a Supabase personal access token (starts with `sbp_`), created by an account that belongs to the project in `index.html`. The anon and `service_role` keys do not work here.
   - `SUPABASE_DB_PASSWORD` — the database password for the project.
   - `SUPABASE_PROJECT_REF` — optional; defaults to the project in `SUPABASE_URL` in `index.html`. Set it only to override that.
3. Deploy the production branch. The production build validates the variables, runs `supabase db push` for pending migrations, then publishes the site. Branch and deploy previews publish the site without connecting to or modifying Supabase.

Keep the access token and database password out of Git and do not expose them to deploy previews; treat both as highly privileged secrets. The first production deploy previews pending migration changes in the build log, then applies them before publishing the site. Migrations should be backward-compatible with the currently deployed front end. The browser still uses the public anon key in `index.html`; never use a service-role key there.

**Netlify Drop:** dragging files manually is not the automated deployment path; it does not run database migrations. Use the Git-connected workflow above when Supabase migrations need to run automatically.

**Cloudflare Pages (Git-based):** push this folder to a GitHub repo, then Cloudflare → Workers & Pages → Connect to Git → leave build command blank, output directory `/`.

**Anywhere else static:** GitHub Pages, Vercel, S3 + CloudFront, your existing static host — all work. The app is a single HTML file with no build step.

> The QR codes embed `https://<your-host>/#play/<id>`. If you change domains later,
> old printed QR codes will stop working — pick a domain you intend to keep.

## 3. Maintenance (`db/maintenance.sql`) — optional

Run once a month, or paste the included `pg_cron` schedule (Pro/Team plans) to run it weekly:

```sql
delete from sessions where updated_at < now() - interval '30 days';
```

Sessions explicitly ended from the organizer's Settings screen now **stay** in Supabase (marked
`ended` with the cost summary embedded) so players can still scan the QR code to see what they owe.
The 30-day rule above sweeps them up automatically; `db/maintenance.sql` also includes an optional
query to delete ended sessions sooner (e.g. 7 days after they ended).

---

## What's in this build

### Court & queue management
- **Live courts** with timers, top-down SVG view with team A/B layout.
- **Build a game** from the picker — pick 4 players → assign teams (drag/tap to swap), or use **Smart Recommendation**: a deterministic fairness-first ranking with configurable wait/game/skill/team-balance weights, compatible-level preference, and bounded candidate search. Idle players rank before playing players, who rank before queued players; checked-out players are excluded.
- **Pick Players → auto-route to queue.** If you pick a player who's still on another court, the picker switches its confirm button from "Start Game" to "Add to Queue" and queues the lineup (with teams pre-assigned) so it starts automatically when those players free up.
- **Swap players mid-game** — every active court has a Swap button that opens the picker pre-populated with the current 4. New players are pulled out of queues they were in; removed players start their wait clock without crediting a game played.
- **Editable queue** — pencil icon on each queue game; drag cards to reorder (on touch screens, long-press and drag anywhere on a card or within 44px of its edge); drag/tap player tiles to swap partners across teams; smart skip-ahead when an earlier queue game's players are still on court.
- **Automatic assignment toggle** — enable it to start complete queued games on open courts as soon as their players are all free; conflicting games stay queued until a court opens. Disable it to return to manual starts.

### Players & history
- **Add / edit / remove players** with 9 skill levels (Newbie → Adv High).
- **Check-in / check-out tracking** — player cards record the check-in date and time when added, and organizers can check players out once they are off court. Checked-out players are grayed out, their check-out button is disabled, and they remain in the regular roster order; they are removed from the queue and cannot be assigned to later games.
- **Player payment estimate** — player cards and the player's live status card show the amount due from saved cost settings; they show “None yet” until settings are saved.
- **Inline edit** — pencil icon lets you change both name *and* skill level on an existing player (level updates propagate via realtime to player views).
- **Partner & opponent history** — every completed game increments per-player counters. Tap a player row to open a modal listing everyone they've partnered with and played against, sorted by frequency.
- **Match history** — completed games appear in the organizer and player views with the court, teams, and completion date/time. A player's view shows only their own matches; scores are not tracked.
- **Wait-time semantics** — wait counts from the moment a game ends, **freezes** the moment they're added to a queue, **resets to 0** when their next game ends, and reads 0 while playing. Prominent colored chip (green/amber/red thresholds, configurable in Settings) on each idle/queued player row.

### Session lifecycle
- **Session rename** (Settings) — propagates to all connected players; local recent-sessions list also updates.
- **Live session cost summary in Settings** — configure **court fee** (split evenly or a flat per-player charge), **cost per shuttlecock**, and **cost per game** (charged per player by the games they played — the "Q-ing summary") before ending. The per-player breakdown updates live and settings are saved with the session; checkout does not change the existing cost-splitting rules.
- **End Session confirmation** — confirms the reviewed summary, saves it into the local snapshot, and keeps the Supabase record (marked `ended`) so players can scan the QR afterwards to see their share.
- **Player-visible cost summary** — after a session ends, anyone scanning the QR sees a "You owe" card with their own breakdown plus the full per-player roster and total.
- **Duplicate Session** — Copy icon on each recent session creates a fresh session with the same roster (cleared stats). Works for both live and ended sessions (falls back to local snapshot).
- **Open ended-session summary** — clicking an ended row on the home screen opens a modal with the saved stats + a **Copy summary** button that produces shareable plain text (player count, games, shuttlecocks, court fee, total, per-player) for pasting into Messenger/WhatsApp.
- **Shuttlecock counter** — one-tap +/− pill in the Courts header tracks shuttles used; feeds the cost summary.

### Refresh & multi-device
- **Organizer refresh stays in session** — URL hash `#org/<sessionId>` is set on entry. Refreshing brings you straight back to the same session.
- **Player refresh stays identified** — the player's chosen name is saved to `localStorage` keyed by session ID. Refreshing takes them right back to their live status card.
- **Realtime sync** — Supabase Postgres changes channel; every change pushes to all connected devices within ~200ms.
- **Session-not-found screen** — if the `#org/...` hash points at a deleted session, the organizer sees a friendly "Can't find session XYZ" with a Back-to-Home button instead of an infinite loader. (Ended sessions are kept, so they still load — showing the saved cost summary.)

### Responsive design
- **Three-column desktop layout** (Players / Courts / Queue) collapses to two-column at <1200px (iPad Air/Pro 11" landscape) and full-stack at <760px (phones).
- **iPad Pro 12.9" landscape** gets a tightened 3-column variant so 2 courts fit side-by-side in the centre.
- **Modals are portaled to `document.body`** so they always render relative to the viewport — fixes a previous iOS Safari bug where opening the queue's Add picker did nothing if the queue rail had scrolled.
- **Sticky rail header** keeps the queue's "Add" button reachable when the queue grows past the rail's visible area.

### Typography & branding
- **Single typeface** — Inter (400/500/600/700/800) loaded once from Google Fonts. The legacy `.display-font` and `.mono` class names remain (used in many places) but both alias to Inter now; visual hierarchy comes from weight + size + tracking on individual elements. Swap to a different family later by editing two CSS rules.
- **Antialiasing normalised** (`-webkit-font-smoothing: antialiased` + `text-rendering: optimizeLegibility`) so weights render consistently on macOS/iOS and Windows/Android.
- **Landing-page credit** — "Created by Tin Tayco 🏸" sits in the hero footer next to the stats. Change it in the `home-hero` block of `index.html` if you fork this for another club.

All current session data remains in JSONB; the initial migration records the existing
table setup for automated deployment. New schema changes should be separate migrations
so Netlify applies only changes that have not already run.

## Cost & limits

Supabase free tier (more than you'll ever use):
- 500 MB database (a session ~5–10 KB → ~100k sessions)
- 2 GB bandwidth / month
- 200 concurrent realtime connections
- Project pauses after 7 days of inactivity (one HTTP request wakes it back up)

Netlify / Cloudflare Pages free tier: unlimited static bandwidth for personal use.

## Future hardening

- **Organizer auth.** If you ever want only "you" to manage sessions, enable Supabase Auth, add a `created_by uuid` column, and tighten the update/delete RLS to `using (created_by = auth.uid())`. Keep `select` open so players can still read.
- **Concurrent organizer edits.** Last-write-wins right now. Fine for one organizer per session; if two phones edit simultaneously a click can be lost. Move the mutation into a Postgres function for read-modify-write atomicity if needed.
- **Player auth / ownership.** Currently anyone with the link can claim any name. For tournaments you'd want a magic-link sign-in per player.
- **Database access.** The current open RLS policies allow anyone with the app's public anon key to read and modify session rows. Before making the app broadly public, add organizer/player authentication and migrate to owner-scoped policies.
