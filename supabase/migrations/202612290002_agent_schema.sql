-- ============================================================
-- AgentX Migration 0002: Conversations, Tasks, Tools & Approvals
-- ============================================================

-- 8. conversations
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New conversation',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_conversations_user on public.conversations(user_id, updated_at desc);

drop trigger if exists trg_conversations_updated_at on public.conversations;
create trigger trg_conversations_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

-- 9. tasks
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  command text not null check (char_length(command) between 1 and 8000),
  status text not null default 'queued' check (status in (
    'queued', 'understanding', 'planning', 'running',
    'waiting_for_permission', 'waiting_for_approval', 'waiting_for_credentials',
    'completed', 'partially_completed', 'failed', 'cancelled', 'expired'
  )),
  summary text,
  error_message text,
  provider_refs text[] not null default '{}',
  plan jsonb,
  result jsonb,
  idempotency_key text,
  token_usage integer not null default 0,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, idempotency_key)
);

create index if not exists idx_tasks_user_created on public.tasks(user_id, created_at desc);
create index if not exists idx_tasks_status on public.tasks(user_id, status);

drop trigger if exists trg_tasks_updated_at on public.tasks;
create trigger trg_tasks_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- 10. messages
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  task_id uuid references public.tasks(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_messages_conversation on public.messages(conversation_id, created_at asc);

-- 11. task_steps
create table if not exists public.task_steps (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  step_order integer not null default 0,
  title text not null,
  provider text,
  connected_account_id uuid references public.connected_accounts(id) on delete set null,
  tool_id text,
  status text not null default 'pending' check (status in (
    'pending', 'running', 'waiting_approval', 'completed', 'failed', 'skipped', 'cancelled'
  )),
  result_summary text,
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_task_steps_task on public.task_steps(task_id, step_order asc);

-- 12. tool_executions
create table if not exists public.tool_executions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  task_step_id uuid references public.task_steps(id) on delete set null,
  tool_id text not null,
  provider text not null,
  connected_account_id uuid references public.connected_accounts(id) on delete set null,
  risk_level smallint not null check (risk_level between 1 and 4),
  input_sanitised jsonb not null default '{}'::jsonb,
  output_sanitised jsonb,
  status text not null check (status in ('succeeded', 'failed', 'blocked', 'awaiting_approval', 'cancelled')),
  error_code text,
  duration_ms integer,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_tool_executions_user on public.tool_executions(user_id, created_at desc);

-- 13. approvals (bound to exact payload hash to prevent replay or mutation)
create table if not exists public.approvals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  task_step_id uuid references public.task_steps(id) on delete set null,
  provider text not null,
  connected_account_id uuid references public.connected_accounts(id) on delete set null,
  tool_id text not null,
  action_type text not null,
  title text not null,
  description text not null,
  risk_level smallint not null check (risk_level between 1 and 4),
  payload jsonb not null,
  payload_hash text not null,
  status text not null default 'pending' check (status in (
    'pending', 'approved', 'rejected', 'edited', 'expired', 'cancelled'
  )),
  decision_note text,
  expires_at timestamptz not null,
  decided_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_approvals_user_status on public.approvals(user_id, status, created_at desc);

-- 14. remembered_permissions
create table if not exists public.remembered_permissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  connected_account_id uuid references public.connected_accounts(id) on delete cascade,
  tool_id text not null,
  action_type text not null,
  decision text not null check (decision in ('allow', 'ask', 'deny')),
  resource_scope jsonb not null default '{}'::jsonb,
  recipient_scope text[] not null default '{}',
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_remembered_permissions_user on public.remembered_permissions(user_id, tool_id)
  where revoked_at is null;
