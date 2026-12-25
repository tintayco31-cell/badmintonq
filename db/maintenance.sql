-- Smash Queue — optional maintenance
-- Run any time you want to clean up stale sessions. Safe to run repeatedly.
-- These are NOT required for the app to work — they just keep the table tidy.
--
-- NOTE: As of the cost-summary update, ending a session no longer deletes its
-- Supabase row. The row is kept (marked  data->>'ended' = 'true'  with the cost
-- summary embedded) so players can still scan the QR code afterwards to see what
-- they owe. That means ended sessions now accumulate — the queries below are how
-- you reclaim that space.

-- ---------------------------------------------------------------------------
-- 1. Delete sessions untouched for 30+ days.
--    Catches both abandoned sessions and ended ones (ending bumps updated_at),
--    so this single rule keeps the table bounded on its own.
-- ---------------------------------------------------------------------------
delete from sessions
where updated_at < now() - interval '30 days';

-- ---------------------------------------------------------------------------
-- 2. (Optional) Delete ENDED sessions sooner — e.g. 7 days after they ended.
--    'endedAt' is stored as a JS epoch in milliseconds inside the JSONB blob.
--    The organizer keeps a local snapshot, so the shared row is only needed
--    while players are still looking up their share.
-- ---------------------------------------------------------------------------
delete from sessions
where (data->>'ended')::boolean is true
  and (data->>'endedAt') is not null
  and to_timestamp((data->>'endedAt')::bigint / 1000.0) < now() - interval '7 days';

-- ---------------------------------------------------------------------------
-- 3. (Optional) Schedule the cleanup automatically via pg_cron.
--    Requires the pg_cron extension (Supabase Pro/Team). Free tier: just
--    re-run the DELETEs above by hand once a month.
-- ---------------------------------------------------------------------------
-- create extension if not exists pg_cron;
-- select cron.schedule(
--   'smash-queue-cleanup',
--   '0 4 * * 1',                  -- every Monday at 04:00 UTC
--   $$ delete from sessions where updated_at < now() - interval '30 days'; $$
-- );

-- ---------------------------------------------------------------------------
-- 4. (Diagnostic) Quick size check — how many sessions, how many already ended.
-- ---------------------------------------------------------------------------
-- select
--   count(*)                                                  as total_sessions,
--   count(*) filter (where (data->>'ended')::boolean is true) as ended_sessions,
--   pg_size_pretty(pg_total_relation_size('sessions'))        as on_disk,
--   max(updated_at)                                           as most_recent_activity
-- from sessions;
