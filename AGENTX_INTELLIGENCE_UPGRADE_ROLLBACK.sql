-- ============================================================
-- AGENTX_INTELLIGENCE_UPGRADE_ROLLBACK.sql
-- Safe Rollback for Migration 0016 (Intelligence Upgrade)
--
-- WARNING: DO NOT run automatically in production.
-- Preserves ALL pre-existing user data (profiles, conversations,
-- messages, tasks, approvals, memories, OAuth vault, billing).
--
-- NOTE: Commented DROP TABLE statements below WOULD permanently
-- erase newly created device/routine/plan/cache rows if enabled.
-- By default this script only removes client-facing grants on the
-- new tables and keeps all newly created data intact.
--
-- Documented service_role grants added by Migration 0016:
--   - GRANT INSERT, UPDATE ON TABLE public.user_preferences TO service_role;
--   - GRANT UPDATE ON TABLE public.memories TO service_role;
-- These grants are intentionally NOT revoked automatically during rollback
-- so pre-existing service_role SELECT/INSERT/DELETE privileges and ongoing
-- companion/recovery operations are never disrupted. If you explicitly wish
-- to revert them after disabling the companion endpoint, run manually:
--   -- revoke insert, update on table public.user_preferences from service_role;
--   -- revoke update on table public.memories from service_role;
-- (Pre-existing SELECT on user_preferences and SELECT/INSERT/DELETE on
--  memories remain intact.)
-- ============================================================

begin;

-- 1. Safe non-destructive rollback: revoke client SELECT on new tables
--    (keeps all newly saved device/routine/plan rows intact for recovery)
revoke all on table public.user_devices from public, anon, authenticated;
revoke all on table public.device_actions from public, anon, authenticated;
revoke all on table public.personal_routines from public, anon, authenticated;
revoke all on table public.execution_plans from public, anon, authenticated;
revoke all on table public.research_cache from public, anon, authenticated;

-- 2. Drop only the sync index (safe, zero data loss)
drop index if exists public.idx_messages_user_recent_sync;

-- 3. Revert tasks.status check ONLY if zero rows currently have status = 'waiting_for_device'
do $$
declare
  v_cnt bigint;
begin
  select count(*) into v_cnt from public.tasks where status = 'waiting_for_device';
  if v_cnt = 0 then
    alter table public.tasks drop constraint if exists tasks_status_check;
    alter table public.tasks
      add constraint tasks_status_check
      check (status in (
        'queued', 'understanding', 'planning', 'running',
        'waiting_for_permission', 'waiting_for_approval', 'waiting_for_credentials',
        'completed', 'partially_completed', 'failed', 'cancelled', 'expired'
      ));
  else
    raise notice 'Preserving waiting_for_device in tasks_status_check because % row(s) use it.', v_cnt;
  end if;
end;
$$;

-- 4. OPTIONAL DESTRUCTIVE CLEANUP (UNCOMMENT ONLY AFTER BACKUP & APPROVAL):
--    WARNING: Permanently deletes newly created records from Migration 0016!
-- drop table if exists public.research_cache;
-- drop table if exists public.execution_plans;
-- drop table if exists public.personal_routines;
-- drop table if exists public.device_actions;
-- drop table if exists public.user_devices;

notify pgrst, 'reload schema';

commit;
