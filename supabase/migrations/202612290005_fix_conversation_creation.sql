-- ============================================================
-- AgentX Targeted Migration 0005: Hardened Least-Privilege Grants
-- Hosted PostgreSQL: 17.12 (kxkgnyaztqtodqgvfkgz)
--
-- Findings resolved:
--   1. postgres default ACL in public granted Dxtm (TRUNCATE,
--      REFERENCES, TRIGGER, MAINTAIN) to anon, authenticated, and
--      service_role with zero SELECT/INSERT/UPDATE/DELETE access.
--   2. Revokes ALL privileges (including Dxtm and PUBLIC) on all
--      31 AgentX-owned tables only — unrelated tables untouched.
--   3. Removes direct authenticated INSERT on messages/conversations
--      and removes direct authenticated writes on automations so
--      users cannot spoof assistant messages or bypass Edge Functions.
--   4. Grants service_role only required per-table DML (no Dxtm;
--      append-only audit_logs & payment_events without DELETE).
--   5. Hardens future default privileges for role postgres in
--      public & private and revokes PUBLIC execute on set_updated_at().
--
-- Safe, transactional, idempotent. Does NOT reset DB, delete rows,
-- disable RLS, or touch existing admin roles / RLS policies.
-- ============================================================

begin;

-- 1. Schema USAGE (keep private invisible to anon & authenticated)
revoke all on schema private from public, anon, authenticated;
grant usage on schema public to authenticated, service_role;
grant usage on schema private to service_role;

-- 2. Strip ALL table privileges (including Dxtm) from PUBLIC, anon,
--    authenticated, and service_role strictly on the 31 AgentX tables.
revoke all on table
  public.account_deletion_requests,
  public.approvals,
  public.audit_logs,
  public.automation_jobs,
  public.automation_runs,
  public.automations,
  public.billing_customers,
  public.connected_accounts,
  public.conversations,
  public.document_chunks,
  public.documents,
  public.integration_health,
  public.integration_permissions,
  public.memories,
  public.messages,
  public.notification_preferences,
  public.notifications,
  public.payment_events,
  public.profiles,
  public.rate_limit_records,
  public.remembered_permissions,
  public.subscriptions,
  public.task_steps,
  public.tasks,
  public.tool_executions,
  public.usage_records,
  public.user_data_exports,
  public.user_preferences,
  public.user_roles
from public, anon, authenticated, service_role;

revoke all on table
  private.oauth_credentials,
  private.oauth_states
from public, anon, authenticated, service_role;

-- 3. Harden function EXECUTE privileges
revoke all on function public.set_updated_at() from public, anon, authenticated, service_role;
revoke all on function public.handle_new_user() from public, anon, authenticated, service_role;
revoke all on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated;

-- 4. Least-privilege AUTHENTICATED grants (all enforced by existing RLS)
--    anon receives ZERO table grants.

-- Core identity & preferences
grant select on table public.profiles to authenticated;
grant update (display_name, avatar_url, purpose, timezone, onboarding_completed)
  on table public.profiles to authenticated;

grant select on table public.user_preferences to authenticated;
grant insert (
  user_id, theme, language, voice_auto_speak, memory_enabled,
  retention_days, ai_disclosure_accepted, quiet_hours_start, quiet_hours_end
) on table public.user_preferences to authenticated;
grant update (
  theme, language, voice_auto_speak, memory_enabled,
  retention_days, ai_disclosure_accepted, quiet_hours_start, quiet_hours_end
) on table public.user_preferences to authenticated;

grant select on table public.user_roles to authenticated;

-- Connected accounts & permissions (writes via OAuth Edge Functions only)
grant select on table public.connected_accounts to authenticated;
grant update (account_label, is_default)
  on table public.connected_accounts to authenticated;
grant select on table public.integration_permissions to authenticated;
grant select on table public.integration_health to authenticated;

-- Conversations (created server-side; client can read, rename title, delete own)
grant select, delete on table public.conversations to authenticated;
grant update (title) on table public.conversations to authenticated;

-- Messages (server-only INSERT via agent-command; client cannot spoof messages/roles)
grant select on table public.messages to authenticated;

-- Tasks, steps, tool executions, approvals (strictly server-driven execution)
grant select, delete on table public.tasks to authenticated;
grant select on table public.task_steps to authenticated;
grant select on table public.tool_executions to authenticated;
grant select on table public.approvals to authenticated;

-- Remembered permissions (client can read, delete, or set revoked_at only)
grant select, delete on table public.remembered_permissions to authenticated;
grant update (revoked_at) on table public.remembered_permissions to authenticated;

-- Automations (writes strictly via automation-manage Edge Function)
grant select on table public.automations to authenticated;
grant select on table public.automation_runs to authenticated;

-- User-controlled AI memory
grant select, delete on table public.memories to authenticated;
grant insert (user_id, category, key, value) on table public.memories to authenticated;
grant update (category, key, value) on table public.memories to authenticated;

-- Documents (cannot forge status='ready' or summary; server sets processing status)
grant select, delete on table public.documents to authenticated;
grant insert (user_id, file_name, mime_type, size_bytes, storage_path)
  on table public.documents to authenticated;
grant select on table public.document_chunks to authenticated;

-- Notifications & preferences
grant select on table public.notifications to authenticated;
grant update (read_at) on table public.notifications to authenticated;
grant select on table public.notification_preferences to authenticated;
grant insert (
  user_id, in_app_enabled, browser_enabled, email_enabled,
  security_alerts, task_updates, approval_alerts
) on table public.notification_preferences to authenticated;
grant update (
  in_app_enabled, browser_enabled, email_enabled,
  security_alerts, task_updates, approval_alerts
) on table public.notification_preferences to authenticated;

-- Immutable audit, usage, billing, exports
grant select on table public.audit_logs to authenticated;
grant select on table public.usage_records to authenticated;
grant select on table public.billing_customers to authenticated;
grant select on table public.subscriptions to authenticated;
grant select on table public.user_data_exports to authenticated;

-- Account deletion requests (cannot forge status='completed' or completed_at)
grant select on table public.account_deletion_requests to authenticated;
grant insert (user_id, reason) on table public.account_deletion_requests to authenticated;

-- 5. Least-privilege SERVICE_ROLE grants (exact Edge Function operations; NO Dxtm)
--    Server-only secrets & internal tables
grant select, insert, update, delete on table private.oauth_credentials to service_role;
grant select, insert, update, delete on table private.oauth_states to service_role;
grant select, insert, update on table public.rate_limit_records to service_role;
grant select, insert, update on table public.automation_jobs to service_role;
grant select, insert, update on table public.payment_events to service_role;

--    Append-only audit & usage records (no UPDATE/DELETE)
grant select, insert on table public.audit_logs to service_role;
grant select, insert on table public.usage_records to service_role;

--    Agent & account operational tables
grant select, insert, update on table public.profiles to service_role;
grant select on table public.user_preferences to service_role;
grant select on table public.user_roles to service_role;
grant select, insert, update on table public.connected_accounts to service_role;
grant select, insert, update on table public.integration_permissions to service_role;
grant select on table public.integration_health to service_role;
grant select, insert, update, delete on table public.conversations to service_role;
grant select, insert on table public.messages to service_role;
grant select, insert, update on table public.tasks to service_role;
grant select, insert, update on table public.task_steps to service_role;
grant select, insert on table public.tool_executions to service_role;
grant select, insert, update on table public.approvals to service_role;
grant select, insert, update on table public.remembered_permissions to service_role;
grant select, insert, update, delete on table public.automations to service_role;
grant select, insert, update on table public.automation_runs to service_role;
grant select, insert, delete on table public.memories to service_role;
grant select, insert, update on table public.documents to service_role;
grant select, insert, update on table public.document_chunks to service_role;
grant select, insert, update on table public.notifications to service_role;
grant select, insert on table public.user_data_exports to service_role;
grant select, insert, update on table public.account_deletion_requests to service_role;
grant select, insert on table public.billing_customers to service_role;
grant select, insert, update on table public.subscriptions to service_role;

-- 6. Prevent future AgentX tables created by postgres from inheriting Dxtm
alter default privileges for role postgres in schema public
  revoke all on tables from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema private
  revoke all on tables from public, anon, authenticated, service_role;

-- 7. Safe idempotent bootstrap check (preserves existing data & admin roles)
insert into public.profiles (id, display_name)
select u.id, coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', '')
from auth.users u
on conflict (id) do nothing;

insert into public.user_preferences (user_id)
select u.id from auth.users u
on conflict (user_id) do nothing;

insert into public.notification_preferences (user_id)
select u.id from auth.users u
on conflict (user_id) do nothing;

-- Only assign baseline 'user' role to accounts that have NO role row yet
-- (preserves existing 'admin' roles without adding redundant rows)
insert into public.user_roles (user_id, role)
select u.id, 'user'
from auth.users u
where not exists (
  select 1 from public.user_roles ur where ur.user_id = u.id
)
on conflict (user_id, role) do nothing;

-- 8. Reload PostgREST schema cache
notify pgrst, 'reload schema';

commit;
