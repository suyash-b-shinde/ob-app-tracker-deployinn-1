-- OB APP Tracker: V1 schema
-- Reviewed migration. Creates tables, constraints, indexes, timestamps and grants.
-- Does NOT drop or overwrite existing objects. Apply to a local/staging project first.
-- RLS policies and history triggers live in 0002_security.sql.

-- gen_random_uuid() is built in (Postgres 13+), so no extension is required.

-- ---------------------------------------------------------------------------
-- Shared timestamp helper
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: one row per auth user (id = auth.users.id)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  name               text not null default '' check (char_length(name) <= 120),
  email              text not null default '',
  linkedin_url       text check (linkedin_url is null or linkedin_url ~* '^https://'),
  naukri_url         text check (naukri_url is null or naukri_url ~* '^https://'),
  preferred_locations text[] not null default '{}',
  target_roles       text[] not null default '{}',
  skills             text[] not null default '{}',
  experience_years   numeric(4, 1) check (experience_years is null or experience_years between 0 and 60),
  expected_salary    numeric(12, 2) check (expected_salary is null or expected_salary >= 0),
  notice_period      text check (notice_period is null or char_length(notice_period) <= 60),
  resume_name        text check (resume_name is null or char_length(resume_name) <= 200),
  resume_path        text,  -- reserved for a private Storage object path; unused in V1
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- jobs: catalogue listings. Written only by administrative / server processes.
-- ---------------------------------------------------------------------------
create table if not exists public.jobs (
  id               uuid primary key default gen_random_uuid(),
  external_job_id  text unique,
  title            text not null check (char_length(title) between 1 and 200),
  company          text not null check (char_length(company) between 1 and 200),
  location         text not null check (char_length(location) between 1 and 120),
  description      text not null default '',
  source           text not null check (source in ('LinkedIn', 'Naukri', 'Company Website', 'Referral', 'Other')),
  application_url  text check (application_url is null or application_url ~* '^https://'),
  work_mode        text not null default 'Unspecified'
                   check (work_mode in ('On-site', 'Hybrid', 'Remote', 'Unspecified')),
  experience_min   integer check (experience_min is null or experience_min >= 0),
  experience_max   integer check (experience_max is null or experience_max >= 0),
  salary_text      text,
  skills           text[] not null default '{}',
  posted_at        timestamptz,
  discovered_at    timestamptz not null default now(),
  is_demo          boolean not null default false,
  is_approved      boolean not null default false,
  created_at       timestamptz not null default now(),
  check (experience_min is null or experience_max is null or experience_min <= experience_max)
);

-- One catalogue entry per normalised application link.
create unique index if not exists jobs_application_url_key
  on public.jobs (lower(application_url))
  where application_url is not null;

-- ---------------------------------------------------------------------------
-- applications: a user's tracked listing (saved, applied, or manual)
-- ---------------------------------------------------------------------------
create table if not exists public.applications (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  job_id            uuid references public.jobs (id) on delete set null,
  title             text not null check (char_length(title) between 1 and 200),
  company           text not null check (char_length(company) between 1 and 200),
  location          text not null check (char_length(location) between 1 and 120),
  source            text not null check (source in ('LinkedIn', 'Naukri', 'Company Website', 'Referral', 'Other')),
  application_url   text check (application_url is null or application_url ~* '^https://'),
  description       text not null default '',
  status            text not null check (status in ('Saved', 'Applied', 'In Progress', 'Selected', 'Rejected')),
  stage             text check (stage is null or stage in (
                      'Awaiting response', 'Shortlisted', 'Assessment',
                      'Technical interview', 'HR interview', 'Offer received')),
  -- Null until the user confirms submission. Saved items stay null.
  applied_at        timestamptz,
  recruiter_name    text check (recruiter_name is null or char_length(recruiter_name) <= 120),
  recruiter_contact text check (recruiter_contact is null or char_length(recruiter_contact) <= 200),
  interview_at      timestamptz,
  follow_up_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- Saved means not yet submitted.
  check (status <> 'Saved' or applied_at is null),
  -- Required by composite foreign keys from child tables (ownership must match parent).
  unique (id, user_id)
);

-- Prevent duplicate tracking of the same catalogue listing, or the same link, per user.
create unique index if not exists applications_user_job_key
  on public.applications (user_id, job_id)
  where job_id is not null;

create unique index if not exists applications_user_url_key
  on public.applications (user_id, lower(application_url))
  where application_url is not null;

create index if not exists applications_user_status_idx on public.applications (user_id, status);
create index if not exists applications_user_updated_idx on public.applications (user_id, updated_at);

create trigger applications_set_updated_at
  before update on public.applications
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- application_comments: timestamped notes, owned by the same user as the parent
-- ---------------------------------------------------------------------------
create table if not exists public.application_comments (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  application_id     uuid not null,
  body               text not null check (char_length(body) between 1 and 5000),
  communication_type text not null default 'General'
                     check (communication_type in ('Email', 'Call', 'Interview', 'General')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  foreign key (application_id, user_id)
    references public.applications (id, user_id) on delete cascade
);

create index if not exists application_comments_application_idx
  on public.application_comments (application_id);

create trigger application_comments_set_updated_at
  before update on public.application_comments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- application_history: system-generated, read-only to clients (written by trigger)
-- ---------------------------------------------------------------------------
create table if not exists public.application_history (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  application_id uuid not null,
  event_type     text not null check (event_type in ('Created', 'StatusChanged', 'StageChanged')),
  previous_value text,
  new_value      text,
  created_at     timestamptz not null default now(),
  foreign key (application_id, user_id)
    references public.applications (id, user_id) on delete cascade
);

create index if not exists application_history_application_idx
  on public.application_history (application_id, created_at);

-- ---------------------------------------------------------------------------
-- Grants (least privilege). RLS (0002) further restricts rows.
-- ---------------------------------------------------------------------------
-- Supabase grants broad default privileges on new public tables. Strip them first,
-- then re-grant only what each role needs. RLS policies (0002) restrict rows further.
revoke all on public.profiles, public.jobs, public.applications,
              public.application_comments, public.application_history
  from anon, authenticated;

grant select, insert, update                on public.profiles             to authenticated;
grant select                                on public.jobs                 to authenticated;
grant select, insert, update, delete        on public.applications         to authenticated;
grant select, insert, update, delete        on public.application_comments to authenticated;
grant select                                on public.application_history  to authenticated;
