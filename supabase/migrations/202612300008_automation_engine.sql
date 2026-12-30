-- ============================================================
-- AgentX Migration 0008: Phase 7 Intelligent Background Automations
-- LOCAL FILE ONLY — DO NOT EXECUTE AGAINST PRODUCTION AUTOMATICALLY
-- Additive only. Preserves existing records, RLS policies, and grants.
-- ============================================================

begin;

alter table public.automations
  add column if not exists automation_type text not null default 'workflow'
    check (automation_type in ('briefing', 'digest', 'report', 'reminder', 'planner', 'workflow')),
  add column if not exists trigger_type text not null default 'schedule'
    check (trigger_type in ('schedule', 'interval', 'deadline', 'manual')),
  add column if not exists frequency text not null default 'daily'
    check (frequency in ('hourly', 'interval', 'daily', 'weekdays', 'weekly', 'monthly', 'deadline_relative', 'custom')),
  add column if not exists execution_time text default '08:00',
  add column if not exists start_date date default current_date,
  add column if not exists end_date date,
  add column if not exists output_destination text not null default 'in_app_briefing'
    check (output_destination in ('in_app_briefing', 'chat_summary', 'draft_doc', 'notification')),
  add column if not exists notification_preference text not null default 'always'
    check (notification_preference in ('always', 'on_approval_or_failure', 'silent')),
  add column if not exists retry_policy jsonb not null default '{"maxAttempts":3,"backoffSeconds":60}'::jsonb,
  add column if not exists last_result_summary text;

alter table public.automation_runs
  add column if not exists trigger_time timestamptz,
  add column if not exists duration_ms integer,
  add column if not exists tools_used text[] not null default '{}',
  add column if not exists providers_used text[] not null default '{}',
  add column if not exists completed_steps jsonb not null default '[]'::jsonb,
  add column if not exists pending_approval_id uuid references public.approvals(id) on delete set null,
  add column if not exists result_summary text,
  add column if not exists retry_count integer not null default 0;

alter table public.automation_runs
  drop constraint if exists automation_runs_status_check;
alter table public.automation_runs
  add constraint automation_runs_status_check
  check (status in (
    'scheduled', 'queued', 'running', 'waiting_approval',
    'waiting_connection', 'completed', 'partially_completed',
    'failed', 'cancelled', 'expired'
  ));

alter table public.automation_jobs
  drop constraint if exists automation_jobs_status_check;
alter table public.automation_jobs
  add constraint automation_jobs_status_check
  check (status in ('pending', 'leased', 'completed', 'failed', 'cancelled', 'dead_letter'));

create index if not exists idx_automations_next_run
  on public.automations(status, next_run_at)
  where status = 'active' and next_run_at is not null;

create index if not exists idx_automation_runs_user_started
  on public.automation_runs(user_id, started_at desc);

-- Atomic job claiming RPC restricted strictly to service_role (prevents duplicate execution)
create or replace function public.claim_due_automation_jobs(
  p_lease_owner text,
  p_batch_size integer default 10,
  p_lease_seconds integer default 300
)
returns setof public.automation_jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with candidate as (
    select id
    from public.automation_jobs
    where (
      (status = 'pending' and scheduled_for <= timezone('utc', now()))
      or (status = 'leased' and lease_expires_at is not null and lease_expires_at < timezone('utc', now()))
    )
    order by scheduled_for asc
    limit greatest(1, least(p_batch_size, 50))
    for update skip locked
  )
  update public.automation_jobs j
  set
    status = 'leased',
    lease_owner = p_lease_owner,
    lease_expires_at = timezone('utc', now()) + make_interval(secs => greatest(30, least(p_lease_seconds, 1800))),
    attempts = j.attempts + 1
  from candidate c
  where j.id = c.id
  returning j.*;
end;
$$;

revoke all on function public.claim_due_automation_jobs(text, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_due_automation_jobs(text, integer, integer) to service_role;

notify pgrst, 'reload schema';

commit;
