import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireAuth } from '../_shared/auth.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import {
  createPkceChallenge,
  encryptSecret,
  generateRandomToken,
  sha256Hex,
} from '../_shared/crypto.ts';

const GOOGLE_PROVIDERS = new Set([
  'gmail',
  'google_calendar',
  'google_drive',
  'google_docs',
  'google_sheets',
  'google_tasks',
  'google_meet',
]);

// Least-privilege scopes requested only when user explicitly connects each app
const PROVIDER_SCOPES: Record<string, string[]> = {
  gmail: [
    'openid',
    'email',
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/gmail.compose',
  ],
  google_calendar: [
    'openid',
    'email',
    'https://www.googleapis.com/auth/calendar.readonly',
    'https://www.googleapis.com/auth/calendar.events',
  ],
  google_drive: [
    'openid',
    'email',
    'https://www.googleapis.com/auth/drive.readonly',
    'https://www.googleapis.com/auth/drive.file',
  ],
  google_docs: ['openid', 'email', 'https://www.googleapis.com/auth/documents'],
  google_sheets: ['openid', 'email', 'https://www.googleapis.com/auth/spreadsheets'],
  google_tasks: ['openid', 'email', 'https://www.googleapis.com/auth/tasks'],
  google_meet: ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events'],
  github: ['read:user', 'repo:status'],
  notion: [],
  slack: ['channels:read', 'chat:write'],
};

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');

  try {
    const user = await requireAuth(req);
    const body = await readJsonWithLimit<{ provider?: string; accountLabel?: string }>(req, 8_000);
    const provider = body.provider ?? '';
    const scopes = PROVIDER_SCOPES[provider];
    if (!scopes) {
      return errorResponse(req, 'Unsupported OAuth provider.', 400, 'UNSUPPORTED_PROVIDER');
    }

    if (!GOOGLE_PROVIDERS.has(provider)) {
      return errorResponse(
        req,
        `OAuth configuration for "${provider}" requires provider credentials in Supabase Edge Function secrets.`,
        503,
        'CREDENTIALS_MISSING',
      );
    }

    const clientId = Deno.env.get('GOOGLE_CLIENT_ID');
    const redirectUri = Deno.env.get('GOOGLE_REDIRECT_URI');
    if (!clientId || !redirectUri) {
      return errorResponse(
        req,
        'Google OAuth is not configured on this server (GOOGLE_CLIENT_ID / GOOGLE_REDIRECT_URI missing).',
        503,
        'CREDENTIALS_MISSING',
      );
    }

    const stateRaw = generateRandomToken(32);
    const stateHash = await sha256Hex(stateRaw);
    const verifier = generateRandomToken(48);
    const challenge = await createPkceChallenge(verifier);
    const encVerifier = await encryptSecret(verifier);

    const admin = getSupabaseAdmin();
    const { error: stateErr } = await admin.rpc('oauth_create_state', {
      p_state_hash: stateHash,
      p_user_id: user.id,
      p_provider: provider,
      p_code_verifier_encrypted: encVerifier.ciphertext,
      p_verifier_iv: encVerifier.iv,
      p_redirect_uri: redirectUri,
      p_requested_scopes: scopes,
      p_account_label: (body.accountLabel ?? provider).trim().slice(0, 60),
      p_expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    });

    if (stateErr) {
      return errorResponse(
        req,
        'Could not create OAuth state record. Apply AGENTX_OAUTH_RPCS.sql so oauth_create_state exists.',
        500,
        'OAUTH_STATE_DB_ERROR',
      );
    }

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', scopes.join(' '));
    authUrl.searchParams.set('access_type', 'offline');
    authUrl.searchParams.set('prompt', 'consent');
    authUrl.searchParams.set('include_granted_scopes', 'true');
    authUrl.searchParams.set('state', stateRaw);
    authUrl.searchParams.set('code_challenge', challenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');

    return jsonResponse(req, { authorizationUrl: authUrl.toString(), provider, requestedScopes: scopes });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    if (code === 'OAUTH_ENCRYPTION_KEY_MISSING' || code === 'OAUTH_ENCRYPTION_KEY_INVALID_LENGTH') {
      return errorResponse(
        req,
        'OAUTH_TOKEN_ENCRYPTION_KEY must be set to a valid 32-byte base64 key in Supabase Edge Function secrets.',
        503,
        code,
      );
    }
    return errorResponse(req, 'Failed to start OAuth flow.', code === 'UNAUTHORIZED' ? 401 : 500, code);
  }
});
