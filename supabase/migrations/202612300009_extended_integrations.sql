-- ============================================================
-- AgentX Migration 0009: Phase 8 Extended Multi-App Integrations
-- LOCAL FILE ONLY — DO NOT EXECUTE AGAINST PRODUCTION AUTOMATICALLY
-- ============================================================

begin;

-- One-time expiring Telegram account linking codes (only SHA-256 hash stored)
create table if not exists public.telegram_link_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  telegram_chat_id text,
  created_at timestamptz not null default timezone('utc', now())
);

alter table public.telegram_link_codes enable row level security;

drop policy if exists telegram_codes_select_own on public.telegram_link_codes;
create policy telegram_codes_select_own
  on public.telegram_link_codes
  for select
  using (auth.uid() = user_id);

revoke all on table public.telegram_link_codes from public, anon;
revoke insert, update, delete on table public.telegram_link_codes from authenticated;
grant select on table public.telegram_link_codes to authenticated;
grant select, insert, update, delete on table public.telegram_link_codes to service_role;

create index if not exists idx_telegram_link_codes_user
  on public.telegram_link_codes(user_id, expires_at desc);

alter table public.integration_health
  add column if not exists supports_oauth boolean not null default true,
  add column if not exists requires_provider_approval boolean not null default false,
  add column if not exists rate_limit_per_min integer not null default 60;

notify pgrst, 'reload schema';

commit;
