-- ============================================================
-- AgentX Migration 0014 (Phase 13): Founder Admin Dashboard
-- LOCAL ONLY — DO NOT EXECUTE AGAINST PRODUCTION WITHOUT APPROVAL
-- Never auto-grants admin to the first user or hardcodes emails.
-- ============================================================

begin;

-- 1. Optional suspension audit metadata columns on public.profiles
alter table public.profiles
  add column if not exists suspended_at timestamptz,
  add column if not exists suspension_reason text;

-- 2. Validated global platform settings (server/admin managed only)
create table if not exists public.platform_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.platform_settings enable row level security;
revoke all on public.platform_settings from public, anon, authenticated;
grant all on public.platform_settings to service_role;

insert into public.platform_settings (key, value)
values (
  'global',
  '{
    "signupEnabled": true,
    "maintenanceMode": false,
    "paidPlansEnabled": false,
    "maxDailyCommandsPerUser": 100,
    "maxUploadSizeMb": 25,
    "defaultRetentionDays": null,
    "publicNoticeBanner": null
  }'::jsonb
)
on conflict (key) do nothing;

-- 3. Immutable append-only admin_audit_logs (blocks UPDATE and DELETE)
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid references auth.users(id) on delete set null,
  action text not null check (char_length(action) between 1 and 120),
  target_type text not null check (char_length(target_type) between 1 and 80),
  target_id text,
  reason text not null check (char_length(reason) between 1 and 400),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_admin_audit_logs_created
  on public.admin_audit_logs(created_at desc);

alter table public.admin_audit_logs enable row level security;
revoke all on public.admin_audit_logs from public, anon, authenticated;
grant select, insert on public.admin_audit_logs to service_role;

create or replace function public.prevent_admin_audit_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'ADMIN_AUDIT_LOG_IMMUTABLE';
end;
$$;

drop trigger if exists trg_admin_audit_logs_immutable on public.admin_audit_logs;
create trigger trg_admin_audit_logs_immutable
  before update or delete on public.admin_audit_logs
  for each row execute function public.prevent_admin_audit_mutation();

-- 4. Keep profiles suspension columns strictly unmodifiable by client roles
revoke update on public.profiles from anon, authenticated;
grant update (display_name, avatar_url, purpose, timezone, onboarding_completed)
  on public.profiles to authenticated;

-- NOTE: Manual founder admin provisioning (run ONLY explicitly by product owner):
-- INSERT INTO public.user_roles (user_id, role)
-- VALUES ('<FOUNDER_AUTH_USER_UUID>', 'admin')
-- ON CONFLICT (user_id, role) DO NOTHING;

commit;
