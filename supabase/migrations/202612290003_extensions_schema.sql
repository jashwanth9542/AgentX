-- ============================================================
-- AgentX Migration 0003: Automations, Memory, Files, Audit & Billing
-- ============================================================

-- 15. automations
create table if not exists public.automations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text,
  natural_language_trigger text not null,
  cron_expression text,
  timezone text not null default 'Asia/Kolkata',
  providers text[] not null default '{}',
  connected_account_ids uuid[] not null default '{}',
  action_plan jsonb not null default '[]'::jsonb,
  approval_policy text not null default 'always_ask' check (approval_policy in ('always_ask', 'remembered_low_risk')),
  status text not null default 'paused' check (status in ('active', 'paused', 'error')),
  last_run_at timestamptz,
  next_run_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_automations_user on public.automations(user_id, status);

drop trigger if exists trg_automations_updated_at on public.automations;
create trigger trg_automations_updated_at
  before update on public.automations
  for each row execute function public.set_updated_at();

-- 16. automation_runs
create table if not exists public.automation_runs (
  id uuid primary key default gen_random_uuid(),
  automation_id uuid not null references public.automations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  idempotency_key text not null,
  status text not null check (status in ('queued', 'running', 'waiting_approval', 'completed', 'failed', 'cancelled')),
  error_message text,
  started_at timestamptz not null default timezone('utc', now()),
  completed_at timestamptz,
  unique (automation_id, idempotency_key)
);

-- 17. automation_jobs (durable job queue with lease & backoff)
create table if not exists public.automation_jobs (
  id uuid primary key default gen_random_uuid(),
  automation_id uuid not null references public.automations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  scheduled_for timestamptz not null,
  lease_owner text,
  lease_expires_at timestamptz,
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  idempotency_key text not null unique,
  status text not null default 'pending' check (status in ('pending', 'leased', 'completed', 'failed', 'cancelled')),
  last_error text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_automation_jobs_due on public.automation_jobs(status, scheduled_for);

-- 18. memories (user-controlled; never stores credentials or tokens)
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in (
    'preferred_name', 'language', 'study_preferences', 'academic_subjects',
    'working_hours', 'communication_preferences', 'frequent_apps', 'project_context', 'custom'
  )),
  key text not null check (char_length(key) between 1 and 120),
  value text not null check (char_length(value) between 1 and 2000),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_memories_user on public.memories(user_id, category);

drop trigger if exists trg_memories_updated_at on public.memories;
create trigger trg_memories_updated_at
  before update on public.memories
  for each row execute function public.set_updated_at();

-- 19. documents
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 26214400),
  storage_path text not null unique,
  status text not null default 'uploaded' check (status in ('uploaded', 'processing', 'ready', 'failed')),
  summary text,
  error_message text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_documents_user on public.documents(user_id, created_at desc);

drop trigger if exists trg_documents_updated_at on public.documents;
create trigger trg_documents_updated_at
  before update on public.documents
  for each row execute function public.set_updated_at();

-- 20. document_chunks
create table if not exists public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  chunk_index integer not null,
  content text not null,
  token_estimate integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  unique (document_id, chunk_index)
);

-- 21. notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in (
    'task_completed', 'task_failed', 'approval_required', 'integration_disconnected',
    'permission_expired', 'upcoming_deadline', 'automation_completed', 'security_event', 'usage_limit'
  )),
  title text not null,
  body text not null,
  action_url text,
  read_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_notifications_user on public.notifications(user_id, created_at desc);

-- 22. notification_preferences
create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  in_app_enabled boolean not null default true,
  browser_enabled boolean not null default false,
  email_enabled boolean not null default false,
  security_alerts boolean not null default true,
  task_updates boolean not null default true,
  approval_alerts boolean not null default true,
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_notification_preferences_updated_at on public.notification_preferences;
create trigger trg_notification_preferences_updated_at
  before update on public.notification_preferences
  for each row execute function public.set_updated_at();

-- 23. audit_logs (immutable from client side)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  actor_role text not null default 'user',
  event_type text not null,
  provider text,
  resource_ref text,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_audit_logs_user on public.audit_logs(user_id, created_at desc);

-- 24. usage_records
create table if not exists public.usage_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  metric text not null check (metric in ('agent_command', 'gemini_tokens', 'tool_call', 'storage_bytes', 'automation_run')),
  quantity bigint not null default 0,
  period_start date not null default current_date,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_usage_records_user_period on public.usage_records(user_id, period_start);

-- 25. rate_limit_records (server-only access)
create table if not exists public.rate_limit_records (
  key text primary key,
  window_start timestamptz not null default timezone('utc', now()),
  count integer not null default 1
);

-- 26. billing_customers
create table if not exists public.billing_customers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  provider text not null default 'razorpay',
  external_customer_id text unique,
  created_at timestamptz not null default timezone('utc', now())
);

-- 27. subscriptions
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_code text not null default 'free',
  status text not null default 'active' check (status in ('active', 'trialing', 'past_due', 'cancelled', 'paused')),
  external_subscription_id text unique,
  current_period_start timestamptz,
  current_period_end timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_subscriptions_updated_at on public.subscriptions;
create trigger trg_subscriptions_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

-- 28. payment_events (idempotent webhook log)
create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  provider text not null default 'razorpay',
  external_event_id text not null unique,
  order_id text,
  payment_id text,
  amount_paise integer,
  currency text not null default 'INR',
  status text not null,
  payload_sanitised jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

-- 29. integration_health
create table if not exists public.integration_health (
  provider text primary key,
  is_configured boolean not null default false,
  status text not null default 'unconfigured' check (status in ('healthy', 'degraded', 'down', 'unconfigured')),
  last_checked_at timestamptz,
  detail text
);

-- 30. user_data_exports
create table if not exists public.user_data_exports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'processing', 'ready', 'failed', 'expired')),
  storage_path text,
  expires_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

-- 31. account_deletion_requests
create table if not exists public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'requested' check (status in ('requested', 'confirmed', 'completed', 'cancelled')),
  reason text,
  requested_at timestamptz not null default timezone('utc', now()),
  completed_at timestamptz
);
