-- ============================================================
-- AGENTX_INTELLIGENCE_UPGRADE_SETUP.sql
-- Migration 0016: Multi-Device AI Companion Intelligence Upgrade
-- Target project: kxkgnyaztqtodqgvfkgz (PostgreSQL 17.12)
--
-- LOCAL FILE ONLY — DO NOT RUN supabase db push OR EXECUTE
-- AGAINST PRODUCTION WITHOUT EXPLICIT APPROVAL.
--
-- Strictly additive, transactional, idempotent where possible.
-- Zero DROP ... CASCADE. Preserves all existing tables, data,
-- accounts, OAuth vault, approvals, and RLS policies.
-- ============================================================

begin;

-- 1. Extend public.user_preferences with Phase 9 accessibility/personalization & revision
alter table public.user_preferences
  add column if not exists explanation_complexity text not null default 'standard',
  add column if not exists large_text_enabled boolean not null default false,
  add column if not exists high_contrast_enabled boolean not null default false,
  add column if not exists hands_free_enabled boolean not null default false,
  add column if not exists screen_reader_enabled boolean not null default false,
  add column if not exists user_mode text not null default 'general',
  add column if not exists communication_style text not null default '',
  add column if not exists revision integer not null default 1;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'chk_user_prefs_explanation_complexity') then
    alter table public.user_preferences
      add constraint chk_user_prefs_explanation_complexity
      check (explanation_complexity in ('simple', 'standard', 'detailed'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_user_prefs_user_mode') then
    alter table public.user_preferences
      add constraint chk_user_prefs_user_mode
      check (user_mode in ('student', 'parent', 'senior', 'professional', 'general'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_user_prefs_comm_style_len') then
    alter table public.user_preferences
      add constraint chk_user_prefs_comm_style_len
      check (char_length(communication_style) <= 120);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_user_prefs_revision_pos') then
    alter table public.user_preferences
      add constraint chk_user_prefs_revision_pos
      check (revision >= 1);
  end if;
end;
$$;

grant update (
  explanation_complexity, large_text_enabled, high_contrast_enabled,
  hands_free_enabled, screen_reader_enabled, user_mode,
  communication_style, revision
) on table public.user_preferences to authenticated;

grant insert, update on table public.user_preferences to service_role;

-- 1b. Extend public.memories for Phase 3 categories & metadata (idempotent, preserves existing rows)
alter table public.memories
  add column if not exists source text not null default 'user_manual',
  add column if not exists confirmed boolean not null default true,
  add column if not exists expires_at timestamptz;

alter table public.memories drop constraint if exists memories_category_check;
alter table public.memories
  add constraint memories_category_check
  check (category in (
    'preferred_name', 'language', 'study_preferences', 'academic_subjects',
    'working_hours', 'communication_preferences', 'frequent_apps',
    'project_context', 'custom',
    'personal_profile', 'education', 'college', 'career_goals',
    'learning_preferences', 'preferred_language', 'assistant_name',
    'communication_style', 'favorite_apps', 'favorite_websites',
    'accessibility_preferences', 'daily_routines', 'voice_shortcuts',
    'frequently_used_commands', 'user_aliases'
  ));

grant update on table public.memories to service_role;

-- 2. Extend public.tasks.status constraint to include waiting_for_device
alter table public.tasks drop constraint if exists tasks_status_check;
alter table public.tasks
  add constraint tasks_status_check
  check (status in (
    'queued', 'understanding', 'planning', 'running',
    'waiting_for_permission', 'waiting_for_approval', 'waiting_for_credentials',
    'waiting_for_device', 'completed', 'partially_completed', 'failed',
    'cancelled', 'expired'
  ));

-- 3. Phase 4 & 6: Registered user devices (no invasive hardware fingerprints)
create table if not exists public.user_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_name text not null check (char_length(trim(device_name)) between 1 and 80),
  platform text not null check (platform in ('desktop_windows', 'desktop_macos', 'desktop_linux', 'android', 'ios', 'web')),
  capabilities text[] not null default '{}',
  status text not null default 'active' check (status in ('active', 'revoked')),
  last_active_at timestamptz not null default timezone('utc', now()),
  revoked_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_user_devices_user_status
  on public.user_devices(user_id, status, last_active_at desc);

drop trigger if exists trg_user_devices_updated_at on public.user_devices;
create trigger trg_user_devices_updated_at
  before update on public.user_devices
  for each row execute function public.set_updated_at();

alter table public.user_devices enable row level security;
revoke all on table public.user_devices from public, anon, authenticated;
grant select on table public.user_devices to authenticated;
grant select, insert, update, delete on table public.user_devices to service_role;

drop policy if exists "user_devices_select_own" on public.user_devices;
create policy "user_devices_select_own" on public.user_devices
  for select to authenticated using (auth.uid() = user_id);

-- 4. Phase 6: Typed, expiring device companion action proposals & results
create table if not exists public.device_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null references public.user_devices(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  approval_id uuid references public.approvals(id) on delete set null,
  action_type text not null check (char_length(action_type) between 1 and 60),
  parameters jsonb not null default '{}'::jsonb check (jsonb_typeof(parameters) = 'object'),
  requires_approval boolean not null default false,
  status text not null default 'waiting_for_device' check (
    status in ('waiting_for_approval', 'waiting_for_device', 'acknowledged', 'completed', 'failed', 'cancelled', 'expired')
  ),
  result jsonb check (result is null or jsonb_typeof(result) = 'object'),
  error_message text check (error_message is null or char_length(error_message) <= 400),
  expires_at timestamptz not null,
  acknowledged_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_device_actions_device_status
  on public.device_actions(user_id, device_id, status, expires_at);

drop trigger if exists trg_device_actions_updated_at on public.device_actions;
create trigger trg_device_actions_updated_at
  before update on public.device_actions
  for each row execute function public.set_updated_at();

alter table public.device_actions enable row level security;
revoke all on table public.device_actions from public, anon, authenticated;
grant select on table public.device_actions to authenticated;
grant select, insert, update, delete on table public.device_actions to service_role;

drop policy if exists "device_actions_select_own" on public.device_actions;
create policy "device_actions_select_own" on public.device_actions
  for select to authenticated using (auth.uid() = user_id);

-- 5. Phase 8: Personal routines & voice shortcuts (versioned, typed actions only)
create table if not exists public.personal_routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  slug text not null check (char_length(slug) between 1 and 60),
  name text not null check (char_length(trim(name)) between 1 and 80),
  trigger_phrase text not null check (char_length(trim(trigger_phrase)) between 2 and 80),
  description text not null default '' check (char_length(description) <= 300),
  steps jsonb not null default '[]'::jsonb check (jsonb_typeof(steps) = 'array'),
  enabled boolean not null default true,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, slug)
);

create index if not exists idx_personal_routines_user
  on public.personal_routines(user_id, enabled, updated_at desc);

drop trigger if exists trg_personal_routines_updated_at on public.personal_routines;
create trigger trg_personal_routines_updated_at
  before update on public.personal_routines
  for each row execute function public.set_updated_at();

alter table public.personal_routines enable row level security;
revoke all on table public.personal_routines from public, anon, authenticated;
grant select on table public.personal_routines to authenticated;
grant select, insert, update, delete on table public.personal_routines to service_role;

drop policy if exists "personal_routines_select_own" on public.personal_routines;
create policy "personal_routines_select_own" on public.personal_routines
  for select to authenticated using (auth.uid() = user_id);

-- 6. Phase 5: Durable multi-step execution plans
create table if not exists public.execution_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  original_command text not null check (char_length(original_command) between 1 and 4000),
  goal text not null check (char_length(goal) between 1 and 500),
  status text not null default 'queued' check (status in (
    'planning', 'queued', 'running', 'waiting_for_approval',
    'waiting_for_credentials', 'waiting_for_device', 'completed',
    'partially_completed', 'failed', 'cancelled', 'expired'
  )),
  plan_data jsonb not null default '{}'::jsonb check (jsonb_typeof(plan_data) = 'object'),
  revision integer not null default 1 check (revision >= 1),
  expires_at timestamptz not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_execution_plans_user_status
  on public.execution_plans(user_id, status, updated_at desc);

drop trigger if exists trg_execution_plans_updated_at on public.execution_plans;
create trigger trg_execution_plans_updated_at
  before update on public.execution_plans
  for each row execute function public.set_updated_at();

alter table public.execution_plans enable row level security;
revoke all on table public.execution_plans from public, anon, authenticated;
grant select on table public.execution_plans to authenticated;
grant select, insert, update, delete on table public.execution_plans to service_role;

drop policy if exists "execution_plans_select_own" on public.execution_plans;
create policy "execution_plans_select_own" on public.execution_plans
  for select to authenticated using (auth.uid() = user_id);

-- 7. Phase 2: Bounded public research cache (service_role only, non-personal public URLs)
create table if not exists public.research_cache (
  query_hash text primary key check (char_length(query_hash) between 16 and 128),
  normalized_query text not null check (char_length(normalized_query) between 1 and 200),
  provider_used text not null,
  research_status text not null check (research_status in ('verified', 'partial', 'unverified', 'provider_unavailable', 'blocked')),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  expires_at timestamptz not null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_research_cache_expires
  on public.research_cache(expires_at);

alter table public.research_cache enable row level security;
revoke all on table public.research_cache from public, anon, authenticated;
grant select, insert, update, delete on table public.research_cache to service_role;

-- 8. Phase 4: Sync cursor performance index on public.messages (reuses existing table)
create index if not exists idx_messages_user_recent_sync
  on public.messages(user_id, created_at desc, id desc);

notify pgrst, 'reload schema';

commit;
