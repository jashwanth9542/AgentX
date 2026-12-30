-- ============================================================
-- AGENTX_SCHEDULING_SAFETY_VERIFY.sql
-- Strictly read-only PASS/FAIL verification for migration 0017
-- (202612300017_atomic_scheduling_rpcs.sql).
-- ============================================================

select
  'column:public.automations.pause_reason' as check_name,
  case when exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'automations'
      and column_name = 'pause_reason'
      and data_type = 'text'
  ) then 'PASS' else 'FAIL' end as status
union all
select
  'constraint:automations_pause_reason_check',
  case when exists (
    select 1 from pg_constraint
    where conname = 'automations_pause_reason_check'
      and conrelid = 'public.automations'::regclass
  ) then 'PASS' else 'FAIL' end
union all
select
  'column:public.automation_jobs.is_final_occurrence',
  case when exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'automation_jobs'
      and column_name = 'is_final_occurrence'
      and data_type = 'boolean'
      and is_nullable = 'NO'
  ) then 'PASS' else 'FAIL' end
union all
select
  'rpc:enqueue_due_automation_job:exists_secdef_search_path',
  case when exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'enqueue_due_automation_job'
      and p.prosecdef = true
      and array_to_string(coalesce(p.proconfig, '{}'::text[]), ',') like '%search_path=""%'
  ) then 'PASS' else 'FAIL' end
union all
select
  'rpc:enqueue_due_automation_job:service_role_only',
  case when
    has_function_privilege('service_role', 'public.enqueue_due_automation_job(uuid, timestamptz, timestamptz, text, integer)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.enqueue_due_automation_job(uuid, timestamptz, timestamptz, text, integer)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.enqueue_due_automation_job(uuid, timestamptz, timestamptz, text, integer)', 'EXECUTE')
  then 'PASS' else 'FAIL' end
union all
select
  'rpc:dispatch_due_reminder:exists_secdef_search_path',
  case when exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'dispatch_due_reminder'
      and p.prosecdef = true
      and array_to_string(coalesce(p.proconfig, '{}'::text[]), ',') like '%search_path=""%'
  ) then 'PASS' else 'FAIL' end
union all
select
  'rpc:dispatch_due_reminder:service_role_only',
  case when
    has_function_privilege('service_role', 'public.dispatch_due_reminder(uuid, timestamptz, timestamptz, text, text, text, text)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.dispatch_due_reminder(uuid, timestamptz, timestamptz, text, text, text, text)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.dispatch_due_reminder(uuid, timestamptz, timestamptz, text, text, text, text)', 'EXECUTE')
  then 'PASS' else 'FAIL' end
union all
select
  'index:idx_notifications_user_dedupe_unique',
  case when exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and tablename = 'notifications'
      and indexname = 'idx_notifications_user_dedupe'
      and indexdef ilike '%UNIQUE%'
      and indexdef not ilike '%WHERE%'
  ) then 'PASS' else 'FAIL' end
order by check_name;
