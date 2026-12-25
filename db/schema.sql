-- Smash Queue — initial schema
-- Run this once in your Supabase project's SQL editor (Project → SQL Editor → New query).
-- Safe to re-run: uses IF NOT EXISTS and DROP/CREATE for policies.

-- One row per session. Everything (players, courts, queue, partner/opponent history,
-- wait-time thresholds, etc.) lives inside the JSONB blob, so feature additions in
-- the front-end never require a DB migration. Ending a session is just another
-- write to this blob (data->>'ended' = 'true' plus an embedded cost summary), so the
-- existing open insert/update policies already cover it — no migration needed for
-- the cost-summary feature. See db/maintenance.sql for cleaning up ended sessions.
create table if not exists sessions (
  id          text primary key,
  data        jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Helpful index for the (rare) "list recent sessions" admin query.
create index if not exists sessions_updated_at_idx on sessions (updated_at desc);

-- Open access: anyone with the (effectively unguessable) session code can read & write.
-- Trade-off: if a code leaks, anyone can edit. For a club app this is fine; if you
-- ever go public, swap these for organizer-owned policies tied to auth.uid().
alter table sessions enable row level security;

drop policy if exists "open read"   on sessions;
drop policy if exists "open insert" on sessions;
drop policy if exists "open update" on sessions;
drop policy if exists "open delete" on sessions;

create policy "open read"   on sessions for select using (true);
create policy "open insert" on sessions for insert with check (true);
create policy "open update" on sessions for update using (true) with check (true);
create policy "open delete" on sessions for delete using (true);

-- Enable realtime so the player view and other organizer devices get pushed updates instantly.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'sessions'
  ) then
    alter publication supabase_realtime add table sessions;
  end if;
end $$;
