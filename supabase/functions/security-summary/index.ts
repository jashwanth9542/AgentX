import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse } from '../_shared/http.ts';
import { requireAuth } from '../_shared/auth.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const user = await requireAuth(req);
    const admin = getSupabaseAdmin();

    const [connectionsRes, permsRes, rememberedRes, auditRes, approvalsRes, memoryCountRes, prefsRes] =
      await Promise.all([
        admin
          .from('connected_accounts')
          .select('id, provider, account_label, account_identity, status, granted_scopes, last_used_at')
          .eq('user_id', user.id),
        admin
          .from('integration_permissions')
          .select('id, connected_account_id, scope, plain_explanation, is_active, granted_at')
          .eq('user_id', user.id)
          .eq('is_active', true),
        admin
          .from('remembered_permissions')
          .select('id, provider, tool_id, action_type, decision, expires_at, created_at')
          .eq('user_id', user.id)
          .is('revoked_at', null),
        admin
          .from('audit_logs')
          .select('id, event_type, provider, summary, created_at')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(50),
        admin
          .from('approvals')
          .select('id, tool_id, provider, status, risk_level, created_at')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(30),
        admin.from('memories').select('id', { count: 'exact', head: true }).eq('user_id', user.id),
        admin.from('user_preferences').select('memory_enabled, retention_days').eq('user_id', user.id).maybeSingle(),
      ]);

    return jsonResponse(req, {
      connections: connectionsRes.data ?? [],
      activePermissions: permsRes.data ?? [],
      rememberedPermissions: rememberedRes.data ?? [],
      recentActivity: auditRes.data ?? [],
      recentApprovals: approvalsRes.data ?? [],
      memoryCount: memoryCountRes.count ?? 0,
      privacy: {
        memoryEnabled: prefsRes.data?.memory_enabled ?? true,
        retentionDays: prefsRes.data?.retention_days ?? null,
      },
      externalProcessors: [
        {
          name: 'Google Gemini API',
          purpose: 'Natural language understanding, planning, and summarisation of minimised excerpts when GEMINI_API_KEY is configured.',
          configured: Boolean(Deno.env.get('GEMINI_API_KEY')),
        },
        {
          name: 'Supabase',
          purpose: 'Authentication, PostgreSQL database with RLS, private file storage, and Edge Functions.',
          configured: true,
        },
      ],
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(req, 'Unable to load security summary.', code === 'UNAUTHORIZED' ? 401 : 500, code);
  }
});
