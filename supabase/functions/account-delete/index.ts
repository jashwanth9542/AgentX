import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireAuth } from '../_shared/auth.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { redactSensitiveText } from '../_shared/security.ts';

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');

  try {
    const user = await requireAuth(req);
    const body = await readJsonWithLimit<{ confirmation?: string; reason?: string }>(req, 4_000);
    if (body.confirmation !== 'DELETE MY ACCOUNT') {
      return errorResponse(
        req,
        'Explicit confirmation string "DELETE MY ACCOUNT" is required.',
        400,
        'CONFIRMATION_REQUIRED',
      );
    }

    const admin = getSupabaseAdmin();
    const safeReason = body.reason ? redactSensitiveText(body.reason).slice(0, 500) : null;

    await admin.from('account_deletion_requests').insert({
      user_id: user.id,
      status: 'confirmed',
      reason: safeReason,
    });

    // 1. Delete user-scoped objects in private storage bucket (best-effort idempotent cleanup)
    try {
      const { data: files } = await admin.storage.from('user-files').list(user.id, { limit: 1000 });
      if (files && files.length > 0) {
        const paths = files.map((f) => `${user.id}/${f.name}`);
        await admin.storage.from('user-files').remove(paths);
      }
    } catch {
      // Continue deletion so storage listing errors cannot trap users inside accounts.
    }

    // 2. Remove encrypted OAuth secrets via service_role-only RPC
    await admin.rpc('oauth_delete_credentials_for_user', { p_user_id: user.id });

    // 3. Log sanitised audit entry before removing auth user
    await admin.from('audit_logs').insert({
      user_id: null,
      actor_role: 'user',
      event_type: 'account_deleted',
      summary: 'User completed confirmed account deletion and credential purge.',
    });

    // 4. Delete auth user (cascades through owned PostgreSQL tables)
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) {
      return errorResponse(req, 'Could not complete account deletion.', 500, 'DELETE_FAILED');
    }

    return jsonResponse(req, { status: 'deleted' });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(req, 'Failed to process account deletion.', code === 'UNAUTHORIZED' ? 401 : 500, code);
  }
});
