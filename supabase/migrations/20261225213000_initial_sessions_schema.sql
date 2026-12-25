-- Initial schema baseline for existing deployments and new Supabase projects.
-- Session features are stored in JSONB, so most front-end changes need no migration.
create table if not exists sessions (
  id          text primary key,
  data        jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists sessions_updated_at_idx on sessions (updated_at desc);

alter table sessions enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'sessions'
  ) then
    execute 'create policy "open read" on public.sessions for select using (true)';
    execute 'create policy "open insert" on public.sessions for insert with check (true)';
    execute 'create policy "open update" on public.sessions for update using (true) with check (true)';
    execute 'create policy "open delete" on public.sessions for delete using (true)';
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'sessions'
  ) then
    alter publication supabase_realtime add table sessions;
  end if;
end $$;
