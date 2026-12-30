-- ============================================================
-- AgentX Migration 0013 (Phase 12): Security & Privacy Hardening
-- LOCAL ONLY — DO NOT EXECUTE AGAINST PRODUCTION WITHOUT APPROVAL
-- Additive, idempotent, transactional. Preserves existing data & RLS.
-- ============================================================

begin;

-- 1. Restrict public.is_admin(uuid) so authenticated users can ONLY check their own UUID
-- (prevents probing arbitrary user UUIDs for admin status).
create or replace function public.is_admin(check_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when auth.uid() is not null and check_user_id <> auth.uid() then false
    else exists (
      select 1
      from public.user_roles ur
      where ur.user_id = check_user_id
        and ur.role = 'admin'
    )
  end;
$$;

revoke all on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated, service_role;

-- 2. Add single-execution replay guard column on public.approvals
alter table public.approvals
  add column if not exists executed_at timestamptz;

create index if not exists idx_approvals_pending_expires
  on public.approvals(user_id, expires_at)
  where status = 'pending';

-- 3. Dedicated sanitised security_events log (server-written; owner read-only)
create table if not exists public.security_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  severity text not null check (severity in ('info', 'low', 'medium', 'high', 'critical')),
  category text not null check (category in (
    'auth', 'mfa', 'approval_replay', 'payload_mismatch', 'rate_limit',
    'upload_blocked', 'oauth', 'data_export', 'account_deletion', 'admin_action'
  )),
  summary text not null check (char_length(summary) between 1 and 500),
  metadata_sanitised jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_security_events_user_created
  on public.security_events(user_id, created_at desc);

alter table public.security_events enable row level security;
revoke all on public.security_events from public, anon, authenticated;
grant select on public.security_events to authenticated;
grant all on public.security_events to service_role;

drop policy if exists "security_events_select_own" on public.security_events;
create policy "security_events_select_own" on public.security_events
  for select using (auth.uid() = user_id);

-- 4. Least-privilege defense-in-depth on existing sensitive tables
revoke truncate, references, trigger on public.profiles from anon, authenticated;
revoke truncate, references, trigger on public.user_roles from anon, authenticated;
revoke truncate, references, trigger on public.approvals from anon, authenticated;
revoke truncate, references, trigger on public.audit_logs from anon, authenticated;
revoke truncate, references, trigger on public.remembered_permissions from anon, authenticated;

-- 5. Ensure user-files bucket stays private and disallows SVG/HTML/executables
update storage.buckets
set
  public = false,
  file_size_limit = 26214400,
  allowed_mime_types = array[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/csv',
    'text/plain'
  ]
where id = 'user-files';

commit;
