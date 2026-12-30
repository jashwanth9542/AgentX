-- ============================================================
-- AgentX Migration 0007: Hands-Free Voice Personalisation
-- Mirrors: AGENTX_VOICE_PERSONALISATION.sql (identical copy)
-- Target project: kxkgnyaztqtodqgvfkgz (PostgreSQL 17.12)
--
-- Additive migration ONLY. Extends public.user_preferences
-- without duplicating existing columns or deleting any records.
-- Preserves existing RLS policies, accounts, and OAuth vaults.
-- ============================================================

begin;

alter table public.user_preferences
  add column if not exists assistant_name text not null default 'AgentX',
  add column if not exists assistant_name_configured boolean not null default false,
  add column if not exists wake_word_enabled boolean not null default false,
  add column if not exists wake_word_aliases text[] not null default '{}',
  add column if not exists assistant_voice_language text not null default 'en-IN',
  add column if not exists assistant_voice_uri text,
  add column if not exists assistant_voice_speed numeric(3,2) not null default 1.00,
  add column if not exists assistant_voice_volume numeric(3,2) not null default 1.00,
  add column if not exists conversation_mode_enabled boolean not null default true,
  add column if not exists conversation_timeout_seconds integer not null default 30,
  add column if not exists private_response_mode boolean not null default false,
  add column if not exists voice_onboarding_completed boolean not null default false;

-- Add check constraints safely (idempotent)
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_user_prefs_assistant_name_len'
  ) then
    alter table public.user_preferences
      add constraint chk_user_prefs_assistant_name_len
      check (char_length(trim(assistant_name)) between 1 and 32);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'chk_user_prefs_voice_speed'
  ) then
    alter table public.user_preferences
      add constraint chk_user_prefs_voice_speed
      check (assistant_voice_speed between 0.60 and 1.80);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'chk_user_prefs_voice_volume'
  ) then
    alter table public.user_preferences
      add constraint chk_user_prefs_voice_volume
      check (assistant_voice_volume between 0.00 and 1.00);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'chk_user_prefs_conv_timeout'
  ) then
    alter table public.user_preferences
      add constraint chk_user_prefs_conv_timeout
      check (conversation_timeout_seconds between 10 and 120);
  end if;
end;
$$;

-- Update column-level authenticated INSERT & UPDATE grants (RLS still enforces auth.uid() = user_id)
grant insert (
  assistant_name, assistant_name_configured, wake_word_enabled, wake_word_aliases,
  assistant_voice_language, assistant_voice_uri, assistant_voice_speed,
  assistant_voice_volume, conversation_mode_enabled, conversation_timeout_seconds,
  private_response_mode, voice_onboarding_completed
) on table public.user_preferences to authenticated;

grant update (
  assistant_name, assistant_name_configured, wake_word_enabled, wake_word_aliases,
  assistant_voice_language, assistant_voice_uri, assistant_voice_speed,
  assistant_voice_volume, conversation_mode_enabled, conversation_timeout_seconds,
  private_response_mode, voice_onboarding_completed
) on table public.user_preferences to authenticated;

notify pgrst, 'reload schema';

commit;
