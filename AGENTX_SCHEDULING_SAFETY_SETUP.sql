-- ============================================================
-- 202612300017_atomic_scheduling_rpcs.sql
-- Atomic scheduling & reminder dispatch RPCs for AgentX
--
-- Fixes confirmed race/loss windows before pg_cron activation:
--   1. One-time / final-occurrence automations are atomically
--      enqueued (is_final_occurrence = true) and paused with
--      pause_reason = 'final_schedule_enqueued' inside ONE DB
--      transaction, so the worker executes the legitimate final
--      job while manually paused automations stay blocked.
--   2. Prevents silent lost executions if automation-scheduler
--      crashes between advancing next_run_at and inserting a job.
--   3. Prevents silent lost reminders if reminder-dispatch
--      crashes between advancing remind_at and inserting a
--      notification.
--
-- Additive, transactional, idempotent, least-privilege.
-- LOCAL FILE ONLY — DO NOT EXECUTE WITHOUT EXPLICIT APPROVAL.
-- ============================================================

begin;

-- 1. Track why an automation is paused so legitimate final scheduled
--    occurrences can execute while manual/error pauses remain blocked.
alter table public.automations
  add column if not exists pause_reason text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'automations_pause_reason_check'
      and conrelid = 'public.automations'::regclass
  ) then
    alter table public.automations
      add constraint automations_pause_reason_check
      check (
        pause_reason is null or pause_reason = any (array[
          'manual'::text,
          'final_schedule_enqueued'::text,
          'completed_one_time'::text,
          'missing_provider'::text,
          'error'::text
        ])
      );
  end if;
end;
$$;

-- 2. Explicitly mark final/one-time scheduled jobs created atomically
--    when the parent automation transitions to paused on enqueue.
alter table public.automation_jobs
  add column if not exists is_final_occurrence boolean not null default false;

-- 3. Atomic enqueue + schedule advancement RPC (single DB transaction).
create or replace function public.enqueue_due_automation_job(
  p_automation_id uuid,
  p_due_slot timestamptz,
  p_next_run_at timestamptz,
  p_idempotency_key text,
  p_max_attempts integer default 3
)
returns table (
  outcome text,
  job_id uuid
)
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_auto public.automations%rowtype;
  v_job_id uuid;
  v_is_final boolean;
begin
  if p_automation_id is null
     or p_due_slot is null
     or coalesce(trim(p_idempotency_key), '') = '' then
    return query select 'invalid_input'::text, null::uuid;
    return;
  end if;

  select * into v_auto
  from public.automations a
  where a.id = p_automation_id
    and a.status = 'active'
    and a.next_run_at = p_due_slot
  for update skip locked;

  if not found then
    return query select 'skipped_race'::text, null::uuid;
    return;
  end if;

  v_is_final := (p_next_run_at is null);

  insert into public.automation_jobs (
    automation_id,
    user_id,
    scheduled_for,
    idempotency_key,
    max_attempts,
    status,
    is_final_occurrence
  )
  values (
    v_auto.id,
    v_auto.user_id,
    p_due_slot,
    p_idempotency_key,
    greatest(1, least(coalesce(p_max_attempts, 3), 5)),
    'pending',
    v_is_final
  )
  on conflict (idempotency_key) do nothing
  returning id into v_job_id;

  -- Runs inside the SAME transaction as the job insert above:
  -- a crash or DB error rolls back BOTH operations together.
  if v_is_final then
    update public.automations
    set next_run_at = null,
        status = 'paused',
        pause_reason = 'final_schedule_enqueued'
    where id = v_auto.id;
  else
    update public.automations
    set next_run_at = p_next_run_at,
        status = 'active',
        pause_reason = null
    where id = v_auto.id;
  end if;

  if v_job_id is null then
    return query select 'duplicate'::text, null::uuid;
  elsif v_is_final then
    return query select 'enqueued_final'::text, v_job_id;
  else
    return query select 'enqueued'::text, v_job_id;
  end if;
end;
$$;

revoke all on function public.enqueue_due_automation_job(uuid, timestamptz, timestamptz, text, integer)
  from public, anon, authenticated;
grant execute on function public.enqueue_due_automation_job(uuid, timestamptz, timestamptz, text, integer)
  to service_role;

-- 4. Atomic reminder notification insert + occurrence advancement RPC.
create or replace function public.dispatch_due_reminder(
  p_reminder_id uuid,
  p_due_at timestamptz,
  p_next_remind_at timestamptz,
  p_dedupe_key text,
  p_title text,
  p_body text,
  p_action_url text default '/app/notifications'
)
returns table (
  outcome text,
  notification_id uuid
)
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_rem public.reminders%rowtype;
  v_notif_id uuid;
begin
  if p_reminder_id is null
     or p_due_at is null
     or coalesce(trim(p_dedupe_key), '') = ''
     or coalesce(trim(p_title), '') = '' then
    return query select 'invalid_input'::text, null::uuid;
    return;
  end if;

  select * into v_rem
  from public.reminders r
  where r.id = p_reminder_id
    and r.remind_at = p_due_at
    and r.status in ('scheduled', 'snoozed')
  for update skip locked;

  if not found then
    return query select 'skipped_race'::text, null::uuid;
    return;
  end if;

  insert into public.notifications (
    user_id,
    category,
    title,
    body,
    action_url,
    dedupe_key
  )
  values (
    v_rem.user_id,
    'upcoming_deadline',
    p_title,
    p_body,
    coalesce(nullif(trim(p_action_url), ''), '/app/notifications'),
    p_dedupe_key
  )
  on conflict (user_id, dedupe_key) do nothing
  returning id into v_notif_id;

  -- Runs inside the SAME transaction as the notification insert above:
  -- a crash or DB error rolls back BOTH operations together.
  if p_next_remind_at is null then
    update public.reminders
    set status = 'completed',
        snoozed_until = null
    where id = v_rem.id;
  else
    update public.reminders
    set remind_at = p_next_remind_at,
        status = 'scheduled',
        snoozed_until = null
    where id = v_rem.id;
  end if;

  if v_notif_id is null then
    return query select 'duplicate'::text, null::uuid;
  else
    return query select 'dispatched'::text, v_notif_id;
  end if;
end;
$$;

revoke all on function public.dispatch_due_reminder(uuid, timestamptz, timestamptz, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.dispatch_due_reminder(uuid, timestamptz, timestamptz, text, text, text, text)
  to service_role;

commit;
