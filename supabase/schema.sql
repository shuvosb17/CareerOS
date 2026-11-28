-- CareerOS / Two Hundred Days — Supabase schema
-- Run in Supabase SQL Editor (Dashboard → SQL → New query).
-- Enables shared question bank per workspace + per-user progress.

create extension if not exists "pgcrypto";

-- ---------- tables first (function body is validated at create time) ----------
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index if not exists workspace_members_user_idx on public.workspace_members (user_id);

create table if not exists public.subjects (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  id text not null,
  name text not null,
  primary key (workspace_id, id)
);

create table if not exists public.topics (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  id text not null,
  subject_id text not null,
  name text not null,
  parent_id text,
  ord int,
  official int,
  primary key (workspace_id, id),
  foreign key (workspace_id, subject_id) references public.subjects (workspace_id, id) on delete cascade
);

create index if not exists topics_subject_idx on public.topics (workspace_id, subject_id);
create index if not exists topics_parent_idx on public.topics (workspace_id, parent_id);

create table if not exists public.questions (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  id text not null,
  topic_id text not null,
  q text not null,
  opts jsonb not null,
  ans int not null,
  exp text not null default '',
  added bigint,
  primary key (workspace_id, id),
  foreign key (workspace_id, topic_id) references public.topics (workspace_id, id) on delete cascade
);

create index if not exists questions_topic_idx on public.questions (workspace_id, topic_id);

create table if not exists public.question_stats (
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  question_id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, workspace_id, question_id)
);

create index if not exists question_stats_ws_idx on public.question_stats (workspace_id, question_id);

create table if not exists public.attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  id text not null,
  data jsonb not null,
  date_ms bigint,
  primary key (user_id, workspace_id, id)
);

create index if not exists attempts_date_idx on public.attempts (user_id, workspace_id, date_ms desc);

create table if not exists public.ledgers (
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, workspace_id)
);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists ledgers_touch on public.ledgers;
create trigger ledgers_touch before update on public.ledgers
for each row execute function public.touch_updated_at();

drop trigger if exists question_stats_touch on public.question_stats;
create trigger question_stats_touch before update on public.question_stats
for each row execute function public.touch_updated_at();

-- SECURITY DEFINER so RLS on workspace_members does not recurse when policies check membership/ownership.
create or replace function public.is_workspace_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_workspace_owner(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = auth.uid() and m.role = 'owner'
  );
$$;

revoke all on function public.is_workspace_member(uuid) from public;
revoke all on function public.is_workspace_owner(uuid) from public;

-- ---------- RLS ----------
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.subjects enable row level security;
alter table public.topics enable row level security;
alter table public.questions enable row level security;
alter table public.question_stats enable row level security;
alter table public.attempts enable row level security;
alter table public.ledgers enable row level security;

-- Drop any legacy/old policies on these tables so no recursive policy can remain.
do $$
declare p record;
begin
  for p in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('workspaces', 'workspace_members', 'subjects', 'topics', 'questions', 'question_stats', 'attempts', 'ledgers')
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy workspaces_select on public.workspaces for select to authenticated
  using (public.is_workspace_member(id) or created_by = (select auth.uid()));

create policy workspaces_insert on public.workspaces for insert to authenticated
  with check (created_by = (select auth.uid()));

create policy workspaces_update on public.workspaces for update to authenticated
  using (public.is_workspace_member(id))
  with check (public.is_workspace_member(id));

create policy members_select on public.workspace_members for select to authenticated
  using (user_id = (select auth.uid()) or public.is_workspace_member(workspace_id));

create policy members_insert on public.workspace_members for insert to authenticated
  with check (user_id = (select auth.uid()) or public.is_workspace_owner(workspace_id));

create policy members_update on public.workspace_members for update to authenticated
  using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));

create policy members_delete on public.workspace_members for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_workspace_owner(workspace_id));

drop policy if exists subjects_all on public.subjects;
create policy subjects_all on public.subjects for all to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

drop policy if exists topics_all on public.topics;
create policy topics_all on public.topics for all to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

drop policy if exists questions_all on public.questions;
create policy questions_all on public.questions for all to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

drop policy if exists stats_all on public.question_stats;
create policy stats_all on public.question_stats for all to authenticated
  using (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id))
  with check (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));

drop policy if exists attempts_all on public.attempts;
create policy attempts_all on public.attempts for all to authenticated
  using (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id))
  with check (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));

drop policy if exists ledgers_all on public.ledgers;
create policy ledgers_all on public.ledgers for all to authenticated
  using (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id))
  with check (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.is_workspace_owner(uuid) to authenticated;
