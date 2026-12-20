-- OB APP Tracker: Row Level Security, history trigger, profile bootstrap.
-- Apply after 0001_schema.sql. Enables RLS on every exposed table.

-- ---------------------------------------------------------------------------
-- Enable RLS on every table exposed through the Data API
-- ---------------------------------------------------------------------------
alter table public.profiles             enable row level security;
alter table public.jobs                 enable row level security;
alter table public.applications         enable row level security;
alter table public.application_comments enable row level security;
alter table public.application_history  enable row level security;

-- ---------------------------------------------------------------------------
-- profiles: only the row whose id is the signed-in user
-- ---------------------------------------------------------------------------
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy profiles_insert_own on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- jobs: signed-in users read approved catalogue entries only; no client writes
-- ---------------------------------------------------------------------------
create policy jobs_select_approved on public.jobs
  for select to authenticated
  using (is_approved);

-- ---------------------------------------------------------------------------
-- applications: owner-only CRUD. Linked job must be an approved catalogue entry.
-- ---------------------------------------------------------------------------
create policy applications_select_own on public.applications
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy applications_insert_own on public.applications
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (
      job_id is null
      or exists (select 1 from public.jobs j where j.id = job_id and j.is_approved)
    )
  );

create policy applications_update_own on public.applications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (
      job_id is null
      or exists (select 1 from public.jobs j where j.id = job_id and j.is_approved)
    )
  );

create policy applications_delete_own on public.applications
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- application_comments: owner-only. The composite FK (application_id, user_id)
-- guarantees the parent application belongs to the same user.
-- ---------------------------------------------------------------------------
create policy comments_select_own on public.application_comments
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy comments_insert_own on public.application_comments
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy comments_update_own on public.application_comments
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy comments_delete_own on public.application_comments
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- application_history: read-only for the owner. No insert/update/delete policies,
-- so clients cannot forge history rows; the trigger below writes them.
-- ---------------------------------------------------------------------------
create policy history_select_own on public.application_history
  for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- History trigger: records creation and status/stage changes atomically.
-- Runs as the definer with a fixed search_path; it only reads the row being changed.
-- ---------------------------------------------------------------------------
create or replace function public.record_application_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.application_history (user_id, application_id, event_type, previous_value, new_value)
    values (new.user_id, new.id, 'Created', null, new.status);
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.application_history (user_id, application_id, event_type, previous_value, new_value)
    values (new.user_id, new.id, 'StatusChanged', old.status, new.status);
  end if;

  if new.stage is distinct from old.stage then
    insert into public.application_history (user_id, application_id, event_type, previous_value, new_value)
    values (new.user_id, new.id, 'StageChanged', old.stage, new.stage);
  end if;

  return new;
end;
$$;

create trigger applications_record_history
  after insert or update of status, stage on public.applications
  for each row execute function public.record_application_history();

-- ---------------------------------------------------------------------------
-- Profile bootstrap: create a profile row when an auth account is created.
-- Passwords are never copied; only name and email from the signup metadata.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', ''),
    coalesce(new.email, '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for any existing auth users (idempotent).
insert into public.profiles (id, name, email)
select u.id, coalesce(u.raw_user_meta_data ->> 'name', ''), coalesce(u.email, '')
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Function privileges: trigger functions must not be callable through the API.
-- ---------------------------------------------------------------------------
revoke execute on function public.record_application_history() from public, anon, authenticated;
revoke execute on function public.handle_new_user()            from public, anon, authenticated;
