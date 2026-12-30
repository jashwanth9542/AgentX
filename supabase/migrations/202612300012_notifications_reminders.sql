-- ============================================================
-- AgentX Migration 0012: Phase 11 Smart Notifications & Reminders
-- LOCAL FILE ONLY — DO NOT EXECUTE AGAINST PRODUCTION AUTOMATICALLY
-- ============================================================

begin;

alter table public.notifications
  add column if not exists priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'urgent')),
  add column if not exists archived_at timestamptz,
  add column if not exists dedupe_key text,
  add column if not exists resource_type text,
  add column if not exists resource_id text,
  add column if not exists expires_at timestamptz;

drop index if exists public.idx_notifications_user_dedupe;
create unique index if not exists idx_notifications_user_dedupe
  on public.notifications(user_id, dedupe_key);

alter table public.notification_preferences
  add column if not exists telegram_enabled boolean not null default false,
  add column if not exists automation_alerts boolean not null default true,
  add column if not exists deadline_reminders boolean not null default true,
  add column if not exists daily_digest boolean not null default false,
  add column if not exists weekly_digest boolean not null default false,
  add column if not exists quiet_hours_start time,
  add column if not exists quiet_hours_end time,
  add column if not exists timezone text not null default 'Asia/Kolkata',
  add column if not exists sensitive_preview boolean not null default false;

-- Reminders table (RLS user-isolated)
create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  notes text,
  remind_at timestamptz not null,
  timezone text not null default 'Asia/Kolkata',
  recurrence text not null default 'none'
    check (recurrence in ('none', 'daily', 'alternate_days', 'weekdays', 'weekly', 'monthly')),
  status text not null default 'scheduled'
    check (status in ('scheduled', 'snoozed', 'completed', 'paused', 'cancelled')),
  delivery_channel text not null default 'in_app'
    check (delivery_channel in ('in_app', 'browser', 'email', 'telegram')),
  related_task_id uuid references public.tasks(id) on delete set null,
  snoozed_until timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.reminders enable row level security;

drop policy if exists reminders_select_own on public.reminders;
create policy reminders_select_own on public.reminders for select using (auth.uid() = user_id);
drop policy if exists reminders_insert_own on public.reminders;
create policy reminders_insert_own on public.reminders for insert with check (auth.uid() = user_id);
drop policy if exists reminders_update_own on public.reminders;
create policy reminders_update_own on public.reminders for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists reminders_delete_own on public.reminders;
create policy reminders_delete_own on public.reminders for delete using (auth.uid() = user_id);

revoke all on table public.reminders from public, anon, authenticated;
grant select, delete on table public.reminders to authenticated;
grant insert (user_id, title, notes, remind_at, timezone, recurrence, status, delivery_channel, related_task_id) on table public.reminders to authenticated;
grant update (title, notes, remind_at, timezone, recurrence, status, delivery_channel, snoozed_until) on table public.reminders to authenticated;
grant select, insert, update, delete on table public.reminders to service_role;

create index if not exists idx_reminders_user_due on public.reminders(user_id, status, remind_at);

drop trigger if exists trg_reminders_updated_at on public.reminders;
create trigger trg_reminders_updated_at
  before update on public.reminders
  for each row execute function public.set_updated_at();

-- Web Push subscriptions (for future background push activation)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_key text not null,
  created_at timestamptz not null default timezone('utc', now())
);

alter table public.push_subscriptions enable row level security;
drop policy if exists push_subs_own on public.push_subscriptions;
create policy push_subs_own on public.push_subscriptions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on table public.push_subscriptions from public, anon;
grant select, insert, delete on table public.push_subscriptions to authenticated;
grant select, insert, update, delete on table public.push_subscriptions to service_role;

notify pgrst, 'reload schema';

commit;
