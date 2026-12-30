-- ============================================================
-- AGENTX_PG_CRON_SETUP.sql
-- Secure pg_cron + pg_net Schedule Configuration (Supabase)
--
-- LOCAL FILE ONLY — DO NOT EXECUTE WITHOUT EXPLICIT APPROVAL.
-- Stores ZERO secrets inside SQL source. Reads AUTOMATION_CRON_SECRET
-- and project base URL from Supabase Vault (`vault.decrypted_secrets`).
--
-- Duplicate prevention:
--   1. Idempotently unschedules existing AgentX jobs before re-creating.
--   2. automation-scheduler atomically advances `next_run_at` via CAS and
--      enqueues due-slot idempotency keys (`sched:<automation_id>:<dueSlotIso>`),
--      preventing overdue automations from flooding duplicate jobs every minute.
--   3. automation-run claims jobs atomically with `claim_due_automation_jobs`
--      (`FOR UPDATE SKIP LOCKED` + lease timeout).
--   4. reminder-dispatch deduplicates notifications via `dedupe_key`
--      and non-partial unique index `idx_notifications_user_dedupe`.
-- ============================================================

-- 1. Enable required extensions (Supabase Dashboard -> Database -> Extensions, or run below)
create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

-- 2. ONE-TIME MANUAL VAULT SETUP (replace placeholders in SQL Editor — NEVER commit real values!)
-- select vault.create_secret('https://kxkgnyaztqtodqgvfkgz.supabase.co/functions/v1', 'agentx_functions_base_url');
-- select vault.create_secret('<SAME_VALUE_AS_AUTOMATION_CRON_SECRET>', 'agentx_automation_cron_secret');

-- 3. Remove previous versions safely (idempotent re-run)
do $$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid from cron.job
    where jobname in (
      'agentx-automation-scheduler',
      'agentx-automation-run',
      'agentx-reminder-dispatch'
    )
  loop
    perform cron.unschedule(v_job_id);
  end loop;
end;
$$;

-- 4. Schedule central automation scheduler (every minute)
select cron.schedule(
  'agentx-automation-scheduler',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'agentx_functions_base_url' limit 1) || '/automation-scheduler',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'agentx_automation_cron_secret' limit 1)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
  $$
);

-- 5. Schedule durable automation worker (every minute; atomic claim RPC prevents double runs)
select cron.schedule(
  'agentx-automation-run',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'agentx_functions_base_url' limit 1) || '/automation-run',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'agentx_automation_cron_secret' limit 1)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
  $$
);

-- 6. Schedule reminder dispatcher (every minute; dedupe_key prevents duplicate notifications)
select cron.schedule(
  'agentx-reminder-dispatch',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'agentx_functions_base_url' limit 1) || '/reminder-dispatch',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'agentx_automation_cron_secret' limit 1)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 15000
  );
  $$
);

-- 7. Read-only verification query (run after setup):
-- select jobid, jobname, schedule, active from cron.job
-- where jobname like 'agentx-%' order by jobname;
