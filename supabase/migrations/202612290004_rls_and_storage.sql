-- ============================================================
-- AgentX Migration 0004: Row Level Security, Grants & Private Storage
-- ============================================================

-- Server-safe admin check function
create or replace function public.is_admin(check_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = check_user_id
      and ur.role = 'admin'
  );
$$;

revoke all on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated;

-- Also bootstrap notification_preferences in handle_new_user (idempotent replacement)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')
  )
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.notification_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.user_roles (user_id, role)
  values (new.id, 'user')
  on conflict (user_id, role) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Ensure private schema tables remain completely inaccessible to client roles
revoke all on all tables in schema private from public, anon, authenticated;

-- Enable RLS on ALL 29 public tables
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.user_roles enable row level security;
alter table public.connected_accounts enable row level security;
alter table public.integration_permissions enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.tasks enable row level security;
alter table public.task_steps enable row level security;
alter table public.tool_executions enable row level security;
alter table public.approvals enable row level security;
alter table public.remembered_permissions enable row level security;
alter table public.automations enable row level security;
alter table public.automation_runs enable row level security;
alter table public.automation_jobs enable row level security;
alter table public.memories enable row level security;
alter table public.documents enable row level security;
alter table public.document_chunks enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.audit_logs enable row level security;
alter table public.usage_records enable row level security;
alter table public.rate_limit_records enable row level security;
alter table public.billing_customers enable row level security;
alter table public.subscriptions enable row level security;
alter table public.payment_events enable row level security;
alter table public.integration_health enable row level security;
alter table public.user_data_exports enable row level security;
alter table public.account_deletion_requests enable row level security;

-- Lock down server-only public tables completely from client roles
revoke all on public.rate_limit_records from public, anon, authenticated;
revoke all on public.payment_events from public, anon, authenticated;
revoke all on public.automation_jobs from public, anon, authenticated;

-- Column-level update guards (prevents privilege escalation & avoids recursive RLS subqueries)
revoke update on public.profiles from anon, authenticated;
grant update (display_name, avatar_url, purpose, timezone, onboarding_completed)
  on public.profiles to authenticated;

revoke update on public.connected_accounts from anon, authenticated;
grant update (account_label, is_default)
  on public.connected_accounts to authenticated;

revoke update on public.remembered_permissions from anon, authenticated;
grant update (revoked_at)
  on public.remembered_permissions to authenticated;

revoke update on public.notifications from anon, authenticated;
grant update (read_at)
  on public.notifications to authenticated;

-- Immutable / server-managed tables: revoke client writes explicitly
revoke insert, update, delete on public.user_roles from anon, authenticated;
revoke insert, update, delete on public.audit_logs from anon, authenticated;
revoke insert, update, delete on public.usage_records from anon, authenticated;
revoke insert, update, delete on public.tool_executions from anon, authenticated;
revoke insert, update, delete on public.approvals from anon, authenticated;
revoke insert, update, delete on public.billing_customers from anon, authenticated;
revoke insert, update, delete on public.subscriptions from anon, authenticated;
revoke insert, update, delete on public.integration_permissions from anon, authenticated;
revoke insert, update, delete on public.integration_health from anon, authenticated;
revoke insert, delete on public.connected_accounts from anon, authenticated;
revoke insert, update on public.tasks from anon, authenticated;
revoke insert, update, delete on public.task_steps from anon, authenticated;
revoke update, delete on public.messages from anon, authenticated;
revoke insert, update, delete on public.automation_runs from anon, authenticated;
revoke insert, update, delete on public.document_chunks from anon, authenticated;
revoke insert, update, delete on public.user_data_exports from anon, authenticated;
revoke update, delete on public.account_deletion_requests from anon, authenticated;

-- Profiles (own read + safe column update only)
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id);

-- User preferences
drop policy if exists "prefs_select_own" on public.user_preferences;
create policy "prefs_select_own" on public.user_preferences for select using (auth.uid() = user_id);
drop policy if exists "prefs_insert_own" on public.user_preferences;
create policy "prefs_insert_own" on public.user_preferences for insert with check (auth.uid() = user_id);
drop policy if exists "prefs_update_own" on public.user_preferences;
create policy "prefs_update_own" on public.user_preferences for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- User roles (READ own roles only; NO client write/escalate)
drop policy if exists "roles_select_own" on public.user_roles;
create policy "roles_select_own" on public.user_roles for select using (auth.uid() = user_id);

-- Connected accounts (read own; update restricted to account_label & is_default)
drop policy if exists "conn_select_own" on public.connected_accounts;
create policy "conn_select_own" on public.connected_accounts for select using (auth.uid() = user_id);
drop policy if exists "conn_update_label_own" on public.connected_accounts;
create policy "conn_update_label_own" on public.connected_accounts
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Integration permissions (read own only)
drop policy if exists "int_perms_select_own" on public.integration_permissions;
create policy "int_perms_select_own" on public.integration_permissions for select using (auth.uid() = user_id);

-- Conversations & Messages
drop policy if exists "conv_all_own" on public.conversations;
create policy "conv_all_own" on public.conversations for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "msg_select_own" on public.messages;
create policy "msg_select_own" on public.messages for select using (auth.uid() = user_id);
drop policy if exists "msg_insert_own" on public.messages;
create policy "msg_insert_own" on public.messages for insert with check (auth.uid() = user_id and role = 'user');

-- Tasks, Steps, Tool Executions (READ/DELETE own history; mutations via Edge Functions)
drop policy if exists "tasks_select_own" on public.tasks;
create policy "tasks_select_own" on public.tasks for select using (auth.uid() = user_id);
drop policy if exists "tasks_delete_own" on public.tasks;
create policy "tasks_delete_own" on public.tasks for delete using (auth.uid() = user_id);
drop policy if exists "steps_select_own" on public.task_steps;
create policy "steps_select_own" on public.task_steps for select using (auth.uid() = user_id);
drop policy if exists "tools_select_own" on public.tool_executions;
create policy "tools_select_own" on public.tool_executions for select using (auth.uid() = user_id);

-- Approvals (READ own only; decisions enforced via approval-decision Edge Function)
drop policy if exists "approvals_select_own" on public.approvals;
create policy "approvals_select_own" on public.approvals for select using (auth.uid() = user_id);

-- Remembered permissions (read/revoke own)
drop policy if exists "rem_perms_select_own" on public.remembered_permissions;
create policy "rem_perms_select_own" on public.remembered_permissions for select using (auth.uid() = user_id);
drop policy if exists "rem_perms_update_own" on public.remembered_permissions;
create policy "rem_perms_update_own" on public.remembered_permissions for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "rem_perms_delete_own" on public.remembered_permissions;
create policy "rem_perms_delete_own" on public.remembered_permissions for delete using (auth.uid() = user_id);

-- Automations & Runs
drop policy if exists "auto_all_own" on public.automations;
create policy "auto_all_own" on public.automations for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "auto_runs_select_own" on public.automation_runs;
create policy "auto_runs_select_own" on public.automation_runs for select using (auth.uid() = user_id);

-- Memories (full user control)
drop policy if exists "memories_all_own" on public.memories;
create policy "memories_all_own" on public.memories for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Documents & Chunks
drop policy if exists "docs_select_own" on public.documents;
create policy "docs_select_own" on public.documents for select using (auth.uid() = user_id);
drop policy if exists "docs_insert_own" on public.documents;
create policy "docs_insert_own" on public.documents for insert with check (auth.uid() = user_id);
drop policy if exists "docs_delete_own" on public.documents;
create policy "docs_delete_own" on public.documents for delete using (auth.uid() = user_id);
drop policy if exists "doc_chunks_select_own" on public.document_chunks;
create policy "doc_chunks_select_own" on public.document_chunks for select using (auth.uid() = user_id);

-- Notifications & Preferences
drop policy if exists "notif_select_own" on public.notifications;
create policy "notif_select_own" on public.notifications for select using (auth.uid() = user_id);
drop policy if exists "notif_update_read_own" on public.notifications;
create policy "notif_update_read_own" on public.notifications for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "notif_prefs_all_own" on public.notification_preferences;
create policy "notif_prefs_all_own" on public.notification_preferences for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Audit logs & Usage (READ own only; IMMUTABLE from clients)
drop policy if exists "audit_select_own" on public.audit_logs;
create policy "audit_select_own" on public.audit_logs for select using (auth.uid() = user_id);
drop policy if exists "usage_select_own" on public.usage_records;
create policy "usage_select_own" on public.usage_records for select using (auth.uid() = user_id);

-- Billing (READ own only; NO client writes)
drop policy if exists "billing_cust_select_own" on public.billing_customers;
create policy "billing_cust_select_own" on public.billing_customers for select using (auth.uid() = user_id);
drop policy if exists "subs_select_own" on public.subscriptions;
create policy "subs_select_own" on public.subscriptions for select using (auth.uid() = user_id);

-- Integration health (authenticated read of non-sensitive status flags)
drop policy if exists "health_select_auth" on public.integration_health;
create policy "health_select_auth" on public.integration_health for select to authenticated using (true);

-- Data exports & Deletion requests
drop policy if exists "exports_select_own" on public.user_data_exports;
create policy "exports_select_own" on public.user_data_exports for select using (auth.uid() = user_id);
drop policy if exists "del_req_select_own" on public.account_deletion_requests;
create policy "del_req_select_own" on public.account_deletion_requests for select using (auth.uid() = user_id);
drop policy if exists "del_req_insert_own" on public.account_deletion_requests;
create policy "del_req_insert_own" on public.account_deletion_requests for insert with check (auth.uid() = user_id and status = 'requested');

-- Enable Realtime publication for live execution timeline (idempotent)
do $$
declare
  tbl text;
begin
  foreach tbl in array array['tasks', 'task_steps', 'approvals', 'notifications']
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception
      when duplicate_object then null;
    end;
  end loop;
end;
$$;

-- Private Supabase Storage bucket for user-specific files
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'user-files',
  'user-files',
  false,
  26214400,
  array[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv',
    'text/plain'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "storage_user_files_select" on storage.objects;
create policy "storage_user_files_select" on storage.objects
  for select using (
    bucket_id = 'user-files' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "storage_user_files_insert" on storage.objects;
create policy "storage_user_files_insert" on storage.objects
  for insert with check (
    bucket_id = 'user-files' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "storage_user_files_delete" on storage.objects;
create policy "storage_user_files_delete" on storage.objects
  for delete using (
    bucket_id = 'user-files' and (storage.foldername(name))[1] = auth.uid()::text
  );
