-- ============================================================
-- AgentX Migration 0001: Core Identity, Preferences & OAuth
-- ============================================================

create extension if not exists "pgcrypto";

-- Dedicated server-only schema (NOT exposed through PostgREST API)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
alter default privileges in schema private revoke all on tables from public, anon, authenticated;
alter default privileges in schema private revoke all on functions from public, anon, authenticated;

-- Updated-at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- 1. profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  purpose text check (purpose in ('student', 'professional', 'freelancer', 'creator', 'other')),
  timezone text not null default 'Asia/Kolkata',
  onboarding_completed boolean not null default false,
  is_suspended boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- 2. user_preferences
create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  theme text not null default 'dark' check (theme in ('dark', 'light', 'system')),
  language text not null default 'en' check (language in ('en', 'te', 'hi')),
  voice_auto_speak boolean not null default false,
  memory_enabled boolean not null default true,
  retention_days integer check (retention_days is null or retention_days between 1 and 3650),
  ai_disclosure_accepted boolean not null default false,
  quiet_hours_start time,
  quiet_hours_end time,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_user_preferences_updated_at on public.user_preferences;
create trigger trg_user_preferences_updated_at
  before update on public.user_preferences
  for each row execute function public.set_updated_at();

-- 3. user_roles (admin roles MUST be provisioned server-side only)
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'admin')),
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  unique (user_id, role)
);

create index if not exists idx_user_roles_user_id on public.user_roles(user_id);

-- 4. connected_accounts (safe user-facing metadata; NO tokens stored here)
create table if not exists public.connected_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in (
    'gmail', 'google_calendar', 'google_drive', 'google_docs', 'google_sheets',
    'google_tasks', 'google_meet', 'github', 'notion', 'slack',
    'whatsapp_business', 'telegram', 'discord', 'microsoft_outlook', 'linkedin'
  )),
  account_label text not null,
  account_identity text not null,
  external_account_id text,
  is_default boolean not null default false,
  status text not null default 'connected' check (status in (
    'connected', 'expired', 'revoked', 'error', 'disconnected'
  )),
  granted_scopes text[] not null default '{}',
  last_used_at timestamptz,
  last_error text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_connected_accounts_user on public.connected_accounts(user_id, provider);

drop trigger if exists trg_connected_accounts_updated_at on public.connected_accounts;
create trigger trg_connected_accounts_updated_at
  before update on public.connected_accounts
  for each row execute function public.set_updated_at();

-- 5. private.oauth_credentials (SERVER-ONLY encrypted tokens)
create table if not exists private.oauth_credentials (
  connected_account_id uuid primary key references public.connected_accounts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  encrypted_access_token text not null,
  encrypted_refresh_token text,
  token_iv text not null,
  refresh_token_iv text,
  key_version integer not null default 1,
  expires_at timestamptz,
  token_type text not null default 'Bearer',
  updated_at timestamptz not null default timezone('utc', now())
);

-- 6. private.oauth_states (single-use PKCE state records)
create table if not exists private.oauth_states (
  state_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  code_verifier_encrypted text not null,
  verifier_iv text not null,
  redirect_uri text not null,
  requested_scopes text[] not null default '{}',
  account_label text,
  used_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_oauth_states_expires on private.oauth_states(expires_at);

-- 7. integration_permissions
create table if not exists public.integration_permissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  connected_account_id uuid not null references public.connected_accounts(id) on delete cascade,
  scope text not null,
  plain_explanation text not null,
  is_active boolean not null default true,
  granted_at timestamptz not null default timezone('utc', now()),
  revoked_at timestamptz,
  unique (connected_account_id, scope)
);

-- Automatic profile & preferences bootstrap on signup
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

  insert into public.user_roles (user_id, role)
  values (new.id, 'user')
  on conflict (user_id, role) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
