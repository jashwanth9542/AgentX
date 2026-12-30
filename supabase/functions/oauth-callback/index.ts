import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { decryptSecret, encryptSecret, sha256Hex } from '../_shared/crypto.ts';

const SCOPE_EXPLANATIONS: Record<string, string> = {
  'openid': 'Verify your Google account identity.',
  'email': 'Identify your connected email address.',
  'https://www.googleapis.com/auth/gmail.readonly': 'Search and read authorised Gmail messages and metadata.',
  'https://www.googleapis.com/auth/gmail.compose': 'Create drafts and send explicitly approved emails.',
  'https://www.googleapis.com/auth/calendar.readonly': 'Read calendars and check availability/conflicts.',
  'https://www.googleapis.com/auth/calendar.events': 'Create, update, or delete explicitly approved calendar events.',
  'https://www.googleapis.com/auth/drive.readonly': 'Search and read metadata/excerpts of accessible Drive files.',
  'https://www.googleapis.com/auth/drive.file': 'Create folders and organise files created or opened by AgentX.',
  'https://www.googleapis.com/auth/documents': 'Read and create authorised Google Docs.',
  'https://www.googleapis.com/auth/spreadsheets': 'Read and append approved rows to Google Sheets.',
  'https://www.googleapis.com/auth/tasks': 'Read and create tasks inside Google Tasks.',
};

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const stateRaw = url.searchParams.get('state');
  const oauthError = url.searchParams.get('error');
  const appOrigin = (Deno.env.get('APP_ORIGIN') ?? 'http://127.0.0.1:4173').replace(/\/+$/, '');

  const failRedirect = (reason: string) =>
    Response.redirect(`${appOrigin}/error/integration?reason=${encodeURIComponent(reason)}`, 302);

  if (oauthError) return failRedirect(oauthError);
  if (!code || !stateRaw) return failRedirect('missing_code_or_state');

  try {
    const stateHash = await sha256Hex(stateRaw);
    const admin = getSupabaseAdmin();
    const nowIso = new Date().toISOString();

    // Atomic single-use state consumption via service_role-only RPC (private schema stays unexposed)
    const { data: stateRows, error: stateErr } = await admin.rpc('oauth_consume_state', {
      p_state_hash: stateHash,
    });
    const stateRow = Array.isArray(stateRows) ? stateRows[0] : stateRows;

    if (stateErr || !stateRow) {
      return failRedirect('invalid_or_expired_state');
    }

    const codeVerifier = await decryptSecret(
      stateRow.code_verifier_encrypted as string,
      stateRow.verifier_iv as string,
    );

    const clientId = Deno.env.get('GOOGLE_CLIENT_ID');
    const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET');
    if (!clientId || !clientSecret) return failRedirect('server_oauth_not_configured');

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: stateRow.redirect_uri as string,
        grant_type: 'authorization_code',
        code_verifier: codeVerifier,
      }),
    });

    if (!tokenRes.ok) return failRedirect('token_exchange_failed');

    const tokens = (await tokenRes.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    };

    const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const userInfo = userInfoRes.ok
      ? ((await userInfoRes.json()) as { id?: string; email?: string })
      : { email: 'Google account' };

    const grantedScopes = (tokens.scope ?? '').split(' ').filter(Boolean);

    // Upsert/avoid accidental duplicates for same user + provider + external Google account
    const { data: existingAcc } = await admin
      .from('connected_accounts')
      .select('id')
      .eq('user_id', stateRow.user_id)
      .eq('provider', stateRow.provider)
      .eq('account_identity', userInfo.email ?? 'Connected account')
      .maybeSingle();

    let accountId = existingAcc?.id as string | undefined;
    if (accountId) {
      await admin
        .from('connected_accounts')
        .update({
          status: 'connected',
          granted_scopes: grantedScopes,
          last_error: null,
          updated_at: nowIso,
        })
        .eq('id', accountId);
    } else {
      const { data: created, error: accErr } = await admin
        .from('connected_accounts')
        .insert({
          user_id: stateRow.user_id,
          provider: stateRow.provider,
          account_label: stateRow.account_label ?? stateRow.provider,
          account_identity: userInfo.email ?? 'Connected account',
          external_account_id: userInfo.id ?? null,
          status: 'connected',
          granted_scopes: grantedScopes,
        })
        .select('id')
        .single();
      if (accErr || !created) return failRedirect('account_save_failed');
      accountId = created.id as string;
    }

    const encAccess = await encryptSecret(tokens.access_token);
    const encRefresh = tokens.refresh_token ? await encryptSecret(tokens.refresh_token) : null;

    const { error: credErr } = await admin.rpc('oauth_upsert_credentials', {
      p_connected_account_id: accountId,
      p_user_id: stateRow.user_id,
      p_provider: stateRow.provider,
      p_encrypted_access_token: encAccess.ciphertext,
      p_token_iv: encAccess.iv,
      p_encrypted_refresh_token: encRefresh?.ciphertext ?? null,
      p_refresh_token_iv: encRefresh?.iv ?? null,
      p_expires_at: new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString(),
    });
    if (credErr) return failRedirect('credential_vault_save_failed');

    if (grantedScopes.length > 0) {
      await admin.from('integration_permissions').upsert(
        grantedScopes.map((scope) => ({
          user_id: stateRow.user_id,
          connected_account_id: accountId,
          scope,
          plain_explanation: SCOPE_EXPLANATIONS[scope] ?? `Granted OAuth scope: ${scope}`,
          is_active: true,
          revoked_at: null,
        })),
        { onConflict: 'connected_account_id,scope' },
      );
    }

    await admin.from('audit_logs').insert({
      user_id: stateRow.user_id,
      event_type: 'integration_connected',
      provider: stateRow.provider,
      resource_ref: accountId,
      summary: `Connected ${stateRow.provider} (${userInfo.email ?? 'account'}) with ${grantedScopes.length} scope(s).`,
    });

    return Response.redirect(
      `${appOrigin}/app/integrations?connected=${encodeURIComponent(String(stateRow.provider))}`,
      302,
    );
  } catch {
    return failRedirect('callback_exception');
  }
});
