-- ============================================================
-- AgentX Migration 0006: Hardened service_role-only OAuth RPCs
-- Mirrors: AGENTX_OAUTH_RPCS.sql (byte-for-byte identical)
-- Target project: kxkgnyaztqtodqgvfkgz (PostgreSQL 17.12)
--
-- Keeps the `private` schema UNEXPOSED to PostgREST while giving
-- Edge Functions safe, atomic, parameter-validated access to
-- private.oauth_states and private.oauth_credentials.
--
-- Transactional, idempotent. Does NOT reset DB, delete user rows,
-- modify RLS, or log/expose credential values.
-- ============================================================

begin;

-- 1. Create single-use PKCE state record with full validation
create or replace function public.oauth_create_state(
  p_state_hash text,
  p_user_id uuid,
  p_provider text,
  p_code_verifier_encrypted text,
  p_verifier_iv text,
  p_redirect_uri text,
  p_requested_scopes text[],
  p_account_label text,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := timezone('utc', now());
begin
  if coalesce(trim(p_state_hash), '') = ''
     or length(p_state_hash) <> 64
     or p_user_id is null
     or coalesce(trim(p_provider), '') = ''
     or p_provider not in (
       'gmail', 'google_calendar', 'google_drive', 'google_docs', 'google_sheets',
       'google_tasks', 'google_meet', 'github', 'notion', 'slack',
       'whatsapp_business', 'telegram', 'discord', 'microsoft_outlook', 'linkedin'
     )
     or coalesce(trim(p_code_verifier_encrypted), '') = ''
     or coalesce(trim(p_verifier_iv), '') = ''
     or coalesce(trim(p_redirect_uri), '') = ''
     or p_redirect_uri !~ '^https?://'
     or p_expires_at is null
     or p_expires_at <= v_now
     or p_expires_at > v_now + interval '15 minutes'
  then
    raise exception 'INVALID_OAUTH_STATE_PARAMS';
  end if;

  insert into private.oauth_states (
    state_hash, user_id, provider, code_verifier_encrypted, verifier_iv,
    redirect_uri, requested_scopes, account_label, expires_at
  ) values (
    p_state_hash, p_user_id, p_provider, p_code_verifier_encrypted, p_verifier_iv,
    p_redirect_uri, coalesce(p_requested_scopes, '{}'),
    left(coalesce(nullif(trim(p_account_label), ''), p_provider), 60),
    p_expires_at
  );

  if not found then
    raise exception 'OAUTH_STATE_INSERT_FAILED';
  end if;
end;
$$;

-- 2. Atomically consume a valid, unused, unexpired OAuth state (prevents replay/TOCTOU)
create or replace function public.oauth_consume_state(p_state_hash text)
returns setof private.oauth_states
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(trim(p_state_hash), '') = '' or length(p_state_hash) <> 64 then
    raise exception 'INVALID_OAUTH_STATE_HASH';
  end if;

  return query
    update private.oauth_states
    set used_at = timezone('utc', now())
    where state_hash = p_state_hash
      and used_at is null
      and expires_at > timezone('utc', now())
    returning *;
end;
$$;

-- 3. Upsert encrypted OAuth credentials with ownership, provider & IV pair validation
create or replace function public.oauth_upsert_credentials(
  p_connected_account_id uuid,
  p_user_id uuid,
  p_provider text,
  p_encrypted_access_token text,
  p_token_iv text,
  p_encrypted_refresh_token text,
  p_refresh_token_iv text,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_has_refresh boolean;
  v_has_refresh_iv boolean;
begin
  if p_connected_account_id is null
     or p_user_id is null
     or coalesce(trim(p_provider), '') = ''
     or coalesce(trim(p_encrypted_access_token), '') = ''
     or coalesce(trim(p_token_iv), '') = ''
  then
    raise exception 'INVALID_OAUTH_CREDENTIAL_PARAMS';
  end if;

  -- Enforce refresh token and refresh-token IV pair consistency
  v_has_refresh := nullif(trim(p_encrypted_refresh_token), '') is not null;
  v_has_refresh_iv := nullif(trim(p_refresh_token_iv), '') is not null;
  if (p_encrypted_refresh_token is not null and not v_has_refresh)
     or (p_refresh_token_iv is not null and not v_has_refresh_iv)
     or (v_has_refresh <> v_has_refresh_iv)
  then
    raise exception 'INVALID_REFRESH_TOKEN_PAIR';
  end if;

  -- Verify connected_account ownership & provider match
  if not exists (
    select 1
    from public.connected_accounts ca
    where ca.id = p_connected_account_id
      and ca.user_id = p_user_id
      and ca.provider = p_provider
  ) then
    raise exception 'OAUTH_ACCOUNT_OWNERSHIP_MISMATCH';
  end if;

  insert into private.oauth_credentials (
    connected_account_id, user_id, provider,
    encrypted_access_token, token_iv,
    encrypted_refresh_token, refresh_token_iv,
    expires_at, updated_at
  ) values (
    p_connected_account_id, p_user_id, p_provider,
    p_encrypted_access_token, p_token_iv,
    case when v_has_refresh then p_encrypted_refresh_token else null end,
    case when v_has_refresh then p_refresh_token_iv else null end,
    p_expires_at, timezone('utc', now())
  )
  on conflict (connected_account_id) do update set
    encrypted_access_token = excluded.encrypted_access_token,
    token_iv = excluded.token_iv,
    encrypted_refresh_token = case
      when excluded.encrypted_refresh_token is not null and excluded.refresh_token_iv is not null
        then excluded.encrypted_refresh_token
      else private.oauth_credentials.encrypted_refresh_token
    end,
    refresh_token_iv = case
      when excluded.encrypted_refresh_token is not null and excluded.refresh_token_iv is not null
        then excluded.refresh_token_iv
      else private.oauth_credentials.refresh_token_iv
    end,
    expires_at = excluded.expires_at,
    updated_at = timezone('utc', now())
  where private.oauth_credentials.user_id = p_user_id
    and private.oauth_credentials.provider = p_provider;

  if not found then
    raise exception 'OAUTH_CREDENTIAL_UPSERT_FAILED';
  end if;
end;
$$;

-- 4. Retrieve encrypted credentials bound to account ID, owner user ID & active account row
create or replace function public.oauth_get_credentials(
  p_connected_account_id uuid,
  p_user_id uuid
)
returns table (
  connected_account_id uuid,
  encrypted_access_token text,
  token_iv text,
  encrypted_refresh_token text,
  refresh_token_iv text,
  expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_connected_account_id is null or p_user_id is null then
    raise exception 'INVALID_OAUTH_LOOKUP_PARAMS';
  end if;

  return query
    select
      c.connected_account_id,
      c.encrypted_access_token,
      c.token_iv,
      c.encrypted_refresh_token,
      c.refresh_token_iv,
      c.expires_at
    from private.oauth_credentials c
    join public.connected_accounts ca
      on ca.id = c.connected_account_id
     and ca.user_id = c.user_id
     and ca.provider = c.provider
    where c.connected_account_id = p_connected_account_id
      and c.user_id = p_user_id;
end;
$$;

-- 5. Update refreshed access token (and optional rotated refresh token pair) with zero-row guard
create or replace function public.oauth_update_access_token(
  p_connected_account_id uuid,
  p_user_id uuid,
  p_encrypted_access_token text,
  p_token_iv text,
  p_encrypted_refresh_token text,
  p_refresh_token_iv text,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_has_refresh boolean;
  v_has_refresh_iv boolean;
begin
  if p_connected_account_id is null
     or p_user_id is null
     or coalesce(trim(p_encrypted_access_token), '') = ''
     or coalesce(trim(p_token_iv), '') = ''
  then
    raise exception 'INVALID_OAUTH_REFRESH_PARAMS';
  end if;

  v_has_refresh := nullif(trim(p_encrypted_refresh_token), '') is not null;
  v_has_refresh_iv := nullif(trim(p_refresh_token_iv), '') is not null;
  if (p_encrypted_refresh_token is not null and not v_has_refresh)
     or (p_refresh_token_iv is not null and not v_has_refresh_iv)
     or (v_has_refresh <> v_has_refresh_iv)
  then
    raise exception 'INVALID_REFRESH_TOKEN_PAIR';
  end if;

  if not exists (
    select 1
    from public.connected_accounts ca
    where ca.id = p_connected_account_id
      and ca.user_id = p_user_id
  ) then
    raise exception 'OAUTH_ACCOUNT_OWNERSHIP_MISMATCH';
  end if;

  update private.oauth_credentials c
  set
    encrypted_access_token = p_encrypted_access_token,
    token_iv = p_token_iv,
    encrypted_refresh_token = case
      when v_has_refresh then p_encrypted_refresh_token
      else c.encrypted_refresh_token
    end,
    refresh_token_iv = case
      when v_has_refresh then p_refresh_token_iv
      else c.refresh_token_iv
    end,
    expires_at = p_expires_at,
    updated_at = timezone('utc', now())
  where c.connected_account_id = p_connected_account_id
    and c.user_id = p_user_id;

  if not found then
    raise exception 'OAUTH_CREDENTIAL_NOT_FOUND';
  end if;
end;
$$;

-- 6. Idempotent account-specific credential deletion (enforces user ownership)
create or replace function public.oauth_delete_credentials_for_account(
  p_connected_account_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_connected_account_id is null or p_user_id is null then
    raise exception 'INVALID_OAUTH_DELETE_PARAMS';
  end if;

  delete from private.oauth_credentials
  where connected_account_id = p_connected_account_id
    and user_id = p_user_id;
end;
$$;

-- 7. Idempotent user-wide credential deletion (account deletion)
create or replace function public.oauth_delete_credentials_for_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null then
    raise exception 'INVALID_OAUTH_DELETE_PARAMS';
  end if;

  delete from private.oauth_credentials
  where user_id = p_user_id;
end;
$$;

-- Lock down ALL 7 RPCs strictly to service_role (zero PUBLIC/anon/authenticated access)
revoke all on function public.oauth_create_state(text, uuid, text, text, text, text, text[], text, timestamptz) from public, anon, authenticated;
grant execute on function public.oauth_create_state(text, uuid, text, text, text, text, text[], text, timestamptz) to service_role;

revoke all on function public.oauth_consume_state(text) from public, anon, authenticated;
grant execute on function public.oauth_consume_state(text) to service_role;

revoke all on function public.oauth_upsert_credentials(uuid, uuid, text, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.oauth_upsert_credentials(uuid, uuid, text, text, text, text, text, timestamptz) to service_role;

revoke all on function public.oauth_get_credentials(uuid, uuid) from public, anon, authenticated;
grant execute on function public.oauth_get_credentials(uuid, uuid) to service_role;

revoke all on function public.oauth_update_access_token(uuid, uuid, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.oauth_update_access_token(uuid, uuid, text, text, text, text, timestamptz) to service_role;

revoke all on function public.oauth_delete_credentials_for_account(uuid, uuid) from public, anon, authenticated;
grant execute on function public.oauth_delete_credentials_for_account(uuid, uuid) to service_role;

revoke all on function public.oauth_delete_credentials_for_user(uuid) from public, anon, authenticated;
grant execute on function public.oauth_delete_credentials_for_user(uuid) to service_role;

notify pgrst, 'reload schema';

commit;
