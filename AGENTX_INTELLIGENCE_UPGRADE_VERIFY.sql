-- ============================================================
-- AGENTX_INTELLIGENCE_UPGRADE_VERIFY.sql
-- STRICTLY READ-ONLY Verification — Returns explicit PASS / FAIL
-- Run AFTER AGENTX_INTELLIGENCE_UPGRADE_SETUP.sql in SQL Editor.
-- ============================================================

with expected_tables(tbl) as (
  values
    ('user_devices'),
    ('device_actions'),
    ('personal_routines'),
    ('execution_plans'),
    ('research_cache')
),
expected_pref_cols(col) as (
  values
    ('explanation_complexity'),
    ('large_text_enabled'),
    ('high_contrast_enabled'),
    ('hands_free_enabled'),
    ('screen_reader_enabled'),
    ('user_mode'),
    ('communication_style'),
    ('revision')
)

-- 1. New tables exist with RLS enabled
select
  'table_rls:' || e.tbl as check_name,
  case when t.rowsecurity is true then 'PASS' else 'FAIL' end as status,
  case
    when t.tablename is null then 'Table missing'
    when t.rowsecurity is not true then 'RLS disabled'
    else 'Exists with RLS enabled'
  end as detail
from expected_tables e
left join pg_tables t on t.schemaname = 'public' and t.tablename = e.tbl

union all

-- 2. New preference columns exist
select
  'column:user_preferences.' || c.col as check_name,
  case when ic.column_name is not null then 'PASS' else 'FAIL' end as status,
  case when ic.column_name is not null then 'Present (' || ic.data_type || ')' else 'Missing column' end as detail
from expected_pref_cols c
left join information_schema.columns ic
  on ic.table_schema = 'public' and ic.table_name = 'user_preferences' and ic.column_name = c.col

union all

-- 3. tasks.status constraint includes waiting_for_device and partially_completed
select
  'tasks_status_constraint' as check_name,
  case
    when pg_get_constraintdef(c.oid) ilike '%waiting_for_device%'
     and pg_get_constraintdef(c.oid) ilike '%partially_completed%'
    then 'PASS' else 'FAIL'
  end as status,
  coalesce(pg_get_constraintdef(c.oid), 'Constraint missing') as detail
from (select 1) s
left join pg_constraint c on c.conname = 'tasks_status_check'

union all

-- 4. Client roles (anon/authenticated) have ZERO direct writes on new tables
select
  'no_direct_client_writes_new_tables' as check_name,
  case
    when exists (
      select 1 from information_schema.role_table_grants
      where table_schema = 'public'
        and grantee in ('anon', 'authenticated')
        and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')
        and table_name in ('user_devices', 'device_actions', 'personal_routines', 'execution_plans', 'research_cache')
    ) then 'FAIL' else 'PASS'
  end as status,
  'All mutations must go through authenticated Edge Functions' as detail

union all

-- 5. research_cache is completely closed to anon & authenticated
select
  'research_cache_no_client_select' as check_name,
  case
    when exists (
      select 1 from information_schema.role_table_grants
      where table_schema = 'public'
        and table_name = 'research_cache'
        and grantee in ('anon', 'authenticated')
    ) then 'FAIL' else 'PASS'
  end as status,
  'research_cache must remain service_role only' as detail

union all

-- 6. Sync index exists on public.messages
select
  'index:idx_messages_user_recent_sync' as check_name,
  case when exists (
    select 1 from pg_indexes
    where schemaname = 'public' and tablename = 'messages' and indexname = 'idx_messages_user_recent_sync'
  ) then 'PASS' else 'FAIL' end as status,
  'Supports incremental cross-device message sync' as detail

union all

-- 7. memories_category_check supports extended Phase 3 categories
select
  'memories_category_constraint' as check_name,
  case
    when pg_get_constraintdef(c.oid) ilike '%college%'
     and pg_get_constraintdef(c.oid) ilike '%career_goals%'
     and pg_get_constraintdef(c.oid) ilike '%user_aliases%'
    then 'PASS' else 'FAIL'
  end as status,
  coalesce(pg_get_constraintdef(c.oid), 'Constraint missing') as detail
from (select 1) s
left join pg_constraint c on c.conname = 'memories_category_check'

union all

-- 8. public.memories metadata columns exist
select
  'memories_metadata_columns' as check_name,
  case
    when count(*) = 3 then 'PASS' else 'FAIL'
  end as status,
  'Found ' || count(*)::text || '/3 columns (source, confirmed, expires_at)' as detail
from information_schema.columns
where table_schema = 'public'
  and table_name = 'memories'
  and column_name in ('source', 'confirmed', 'expires_at')

union all

-- 9. service_role INSERT privilege on public.user_preferences
select
  'grant:service_role_insert_user_preferences' as check_name,
  case when has_table_privilege('service_role', 'public.user_preferences', 'INSERT') then 'PASS' else 'FAIL' end as status,
  'Required for companion preferences upsert/bootstrap' as detail

union all

-- 10. service_role UPDATE privilege on public.user_preferences
select
  'grant:service_role_update_user_preferences' as check_name,
  case when has_table_privilege('service_role', 'public.user_preferences', 'UPDATE') then 'PASS' else 'FAIL' end as status,
  'Required for companion preferences update' as detail

union all

-- 11. service_role UPDATE privilege on public.memories
select
  'grant:service_role_update_memories' as check_name,
  case when has_table_privilege('service_role', 'public.memories', 'UPDATE') then 'PASS' else 'FAIL' end as status,
  'Required for companion memory update and overwrite' as detail

order by status desc, check_name;
