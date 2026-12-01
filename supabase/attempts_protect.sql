-- Protect exam attempt reports in Supabase.
-- Run in Dashboard → SQL → New query after schema.sql.
-- Goal: reports can be inserted/updated by the owner, but never deleted by the app,
-- and answer payloads cannot be overwritten with emptier data.

alter table public.attempts
  add column if not exists created_at timestamptz not null default now();

-- Replace blanket all-policy with select/insert/update only (no delete).
drop policy if exists attempts_all on public.attempts;
drop policy if exists attempts_select on public.attempts;
drop policy if exists attempts_insert on public.attempts;
drop policy if exists attempts_update on public.attempts;
drop policy if exists attempts_delete on public.attempts;

create policy attempts_select on public.attempts
  for select to authenticated
  using (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));

create policy attempts_insert on public.attempts
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));

create policy attempts_update on public.attempts
  for update to authenticated
  using (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id))
  with check (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));

-- Block destructive overwrites of an existing report's score / answers.
create or replace function public.protect_attempt_payload()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  old_items jsonb;
  new_items jsonb;
  old_total int;
  new_total int;
  old_correct int;
  new_correct int;
begin
  if tg_op <> 'UPDATE' then
    return new;
  end if;

  old_items := coalesce(old.data->'items', '[]'::jsonb);
  new_items := coalesce(new.data->'items', '[]'::jsonb);
  old_total := coalesce((old.data->>'total')::int, 0);
  new_total := coalesce((new.data->>'total')::int, 0);
  old_correct := coalesce((old.data->>'correct')::int, 0);
  new_correct := coalesce((new.data->>'correct')::int, 0);

  -- Never allow wiping answers or shrinking the scored paper.
  if jsonb_array_length(new_items) < jsonb_array_length(old_items) then
    raise exception 'Attempt report answers cannot be removed';
  end if;
  if new_total < old_total then
    raise exception 'Attempt report total cannot decrease';
  end if;
  -- Keep original score fields if the new payload looks incomplete.
  if new_total = old_total and new_correct = 0 and old_correct > 0 and jsonb_array_length(new_items) = 0 then
    raise exception 'Attempt report cannot be overwritten with empty data';
  end if;

  return new;
end;
$$;

drop trigger if exists attempts_protect on public.attempts;
create trigger attempts_protect
  before update on public.attempts
  for each row execute function public.protect_attempt_payload();

revoke delete on public.attempts from authenticated;
grant select, insert, update on public.attempts to authenticated;
