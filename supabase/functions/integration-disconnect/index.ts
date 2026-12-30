import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireAuth } from '../_shared/auth.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { decryptSecret } from '../_shared/crypto.ts';

const GOOGLE_PROVIDERS = new Set([
  'gmail',
  'google_calendar',
  'google_drive',
  'google_docs',
  'google_sheets',
  'google_tasks',
  'google_meet',
]);

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');

  try {
    const user = await requireAuth(req);
    const body = await readJsonWithLimit<{ connectedAccountId?: string }>(req, 8_000);
    if (!body.connectedAccountId) {
      return errorResponse(req, 'connectedAccountId is required.', 400, 'INVALID_INPUT');
    }

    const admin = getSupabaseAdmin();
    const { data: account } = await admin
      .from('connected_accounts')
      .select('id, provider, account_identity')
      .eq('id', body.connectedAccountId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!account) return errorResponse(req, 'Connected account not found.', 404, 'NOT_FOUND');

    let providerRevoked = false;
    const { data: credsRows } = await admin.rpc('oauth_get_credentials', {
      p_connected_account_id: account.id,
      p_user_id: user.id,
    });
    const creds = Array.isArray(credsRows) ? credsRows[0] : credsRows;

    // Revoke ONLY explicit Google providers at Google's endpoint (never send GitHub tokens there!)
    if (creds && GOOGLE_PROVIDERS.has(String(account.provider))) {
      try {
        const tokenToRevoke =
          creds.encrypted_refresh_token && creds.refresh_token_iv
            ? await decryptSecret(creds.encrypted_refresh_token as string, creds.refresh_token_iv as string)
            : await decryptSecret(creds.encrypted_access_token as string, creds.token_iv as string);
        const revokeRes = await fetch('https://oauth2.googleapis.com/revoke', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: tokenToRevoke }),
        });
        providerRevoked = revokeRes.ok;
      } catch {
        providerRevoked = false;
      }
    }

    const nowIso = new Date().toISOString();
    await admin.rpc('oauth_delete_credentials_for_account', {
      p_connected_account_id: account.id,
      p_user_id: user.id,
    });
    await admin
      .from('connected_accounts')
      .update({ status: 'disconnected', granted_scopes: [], updated_at: nowIso })
      .eq('id', account.id)
      .eq('user_id', user.id);

    await admin
      .from('integration_permissions')
      .update({ is_active: false, revoked_at: nowIso })
      .eq('connected_account_id', account.id)
      .eq('user_id', user.id);

    await admin
      .from('remembered_permissions')
      .update({ revoked_at: nowIso })
      .eq('connected_account_id', account.id)
      .eq('user_id', user.id);

    // Pause active automations bound specifically to this account ID
    await admin
      .from('automations')
      .update({ status: 'paused' })
      .eq('user_id', user.id)
      .eq('status', 'active')
      .contains('connected_account_ids', [account.id]);

    // If no other connected account remains for this provider, pause provider-level automations too
    const { data: remainingAccounts } = await admin
      .from('connected_accounts')
      .select('id')
      .eq('user_id', user.id)
      .eq('provider', account.provider)
      .eq('status', 'connected')
      .limit(1);

    if (!remainingAccounts || remainingAccounts.length === 0) {
      await admin
        .from('automations')
        .update({ status: 'paused' })
        .eq('user_id', user.id)
        .eq('status', 'active')
        .contains('providers', [account.provider]);
    }

    await admin.from('audit_logs').insert({
      user_id: user.id,
      event_type: 'integration_disconnected',
      provider: account.provider,
      resource_ref: account.id,
      summary: `Disconnected ${account.provider} (provider revocation: ${providerRevoked ? 'confirmed' : 'local only'}).`,
    });

    return jsonResponse(req, {
      status: 'disconnected',
      providerRevoked,
      connectedAccountId: account.id,
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(req, 'Failed to disconnect account.', code === 'UNAUTHORIZED' ? 401 : 500, code);
  }
});
