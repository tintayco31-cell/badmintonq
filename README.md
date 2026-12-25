# Smash Queue — Deployment Package

Static HTML front-end + Supabase (Postgres + realtime) back-end.
Total setup time: ~10 minutes. Free tier covers a badminton club indefinitely.

```
SMASH-QUEUE-DEPLOY/
├── index.html             ← Front-end (drop on any static host)
├── db/
│   ├── schema.sql         ← Run once to provision the database
│   └── maintenance.sql    ← Optional cleanup queries
└── README.md              ← this file
```

There is no separate back-end process. Supabase hosts the database, REST API, and
realtime channels — the front-end talks to it directly with the public anon key.

---

## 1. Database (`db/schema.sql`)

1. Create a free project at [supabase.com](https://supabase.com). Pick the region nearest your players, save the DB password somewhere safe (you won't need it for the app), wait ~2 min for provisioning.
2. Open **SQL Editor → New query**, paste the contents of [`db/schema.sql`](db/schema.sql), and click **Run**.
3. That's it — one `sessions` table, four open-access RLS policies, and the realtime publication.

> **Why JSONB?** The whole session (players, courts, queue, partner & opponent
> history, wait-time tracking, shuttlecock count, team assignments, end-of-session
> summary metadata) lives in one `data` column. Front-end feature additions never
> require a DB migration.

The script is idempotent — safe to re-run if you change Supabase projects.

## 2. Front-end (`index.html`)

Open `index.html` in a text editor. Near the top of the second `<script>` block:

```js
const SUPABASE_URL = 'YOUR_SUPABASE_URL';
const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY';
```

Paste the **Project URL** and **anon public** key from Supabase **Project Settings → API**.

> The anon key is meant to be public — RLS policies are what protect data.
> Never paste the `service_role` key; it bypasses RLS and must not ship to a browser.

### Test locally

Open `index.html` in your browser. Create a session, add players, then open the URL
with `#play/<sessionId>` in another tab/device — it should sync in real time. If you see
the "Supabase setup needed" screen, the credentials are still placeholders.

### Deploy (pick one)

**Netlify drop (no Git):** drag `index.html` onto [app.netlify.com/drop](https://app.netlify.com/drop). Done — you get a `https://<name>.netlify.app` URL with free TLS and CDN.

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
- **Build a game** from the picker — pick 4 players → assign teams (drag/tap to swap), or use the **Smart Recommendation (beta)** which picks based on longest wait, level similarity, and partnership novelty (anchor = longest-waiting player; bounded combinatorial search over the next 14 candidates).
- **Pick Players → auto-route to queue.** If you pick a player who's still on another court, the picker switches its confirm button from "Start Game" to "Add to Queue" and queues the lineup (with teams pre-assigned) so it starts automatically when those players free up.
- **Swap players mid-game** — every active court has a Swap button that opens the picker pre-populated with the current 4. New players are pulled out of queues they were in; removed players start their wait clock without crediting a game played.
- **Editable queue** — pencil icon on each queue game; drag/tap to swap partners across teams; smart skip-ahead when an earlier queue game's players are still on court.

### Players & history
- **Add / edit / remove players** with 9 skill levels (Newbie → Adv High).
- **Inline edit** — pencil icon lets you change both name *and* skill level on an existing player (level updates propagate via realtime to player views).
- **Partner & opponent history** — every completed game increments per-player counters. Tap a player row to open a modal listing everyone they've partnered with and played against, sorted by frequency.
- **Wait-time semantics** — wait counts from the moment a game ends, **freezes** the moment they're added to a queue, **resets to 0** when their next game ends, and reads 0 while playing. Prominent colored chip (green/amber/red thresholds, configurable in Settings) on each idle/queued player row.

### Session lifecycle
- **Session rename** (Settings) — propagates to all connected players; local recent-sessions list also updates.
- **End Session with cost summary** — Settings asks for **court fee** (split evenly or a flat per-player charge), **cost per shuttlecock**, and **cost per game** (charged per player by the games they played — the "Q-ing summary"). It computes each player's payment live, saves the summary into the local snapshot, and keeps the Supabase record (marked `ended`) so players can scan the QR afterwards to see their share.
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

None of these changes required a DB schema update — `db/schema.sql` from any
previous version of this package still works as-is.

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
- **Smart Recommendation tuning.** The `W_LEVEL` and `W_PARTNER` weights at the top of the recommendation function are tunable. Surface them in Settings (slider) if your club has strong opinions on level-mixing vs partnership-rotation tradeoffs.
