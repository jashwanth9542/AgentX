import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse } from '../_shared/http.ts';
import { requireAuth } from '../_shared/auth.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { sanitizeForExport } from '../_shared/security.ts';

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST' && req.method !== 'GET') {
    return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');
  }

  try {
    const user = await requireAuth(req);
    const admin = getSupabaseAdmin();

    const [
      profile,
      prefs,
      accounts,
      conversations,
      messages,
      tasks,
      approvals,
      rememberedPermissions,
      memories,
      automations,
      documents,
      notifications,
      audit,
    ] = await Promise.all([
      admin
        .from('profiles')
        .select('id, display_name, avatar_url, purpose, timezone, onboarding_completed, created_at, updated_at')
        .eq('id', user.id)
        .maybeSingle(),
      admin.from('user_preferences').select('*').eq('user_id', user.id).maybeSingle(),
      admin
        .from('connected_accounts')
        .select('id, provider, account_label, account_identity, status, granted_scopes, last_used_at, created_at')
        .eq('user_id', user.id),
      admin.from('conversations').select('id, title, created_at, updated_at').eq('user_id', user.id).limit(500),
      admin.from('messages').select('id, conversation_id, role, content, task_id, created_at').eq('user_id', user.id).limit(2000),
      admin.from('tasks').select('id, conversation_id, command, status, summary, created_at, completed_at').eq('user_id', user.id).limit(500),
      admin.from('approvals').select('id, task_id, provider, tool_id, action_type, risk_level, status, payload_hash, created_at, decided_at').eq('user_id', user.id).limit(500),
      admin.from('remembered_permissions').select('id, provider, tool_id, action_type, decision, expires_at, revoked_at, created_at').eq('user_id', user.id).limit(200),
      admin.from('memories').select('id, category, key, value, created_at, updated_at').eq('user_id', user.id).limit(500),
      admin.from('automations').select('id, name, description, natural_language_trigger, cron_expression, timezone, providers, approval_policy, status, last_run_at, next_run_at, created_at').eq('user_id', user.id).limit(200),
      admin.from('documents').select('id, file_name, mime_type, size_bytes, status, summary, created_at').eq('user_id', user.id).limit(500),
      admin.from('notifications').select('id, category, title, body, read_at, created_at').eq('user_id', user.id).limit(500),
      admin.from('audit_logs').select('event_type, provider, summary, created_at').eq('user_id', user.id).limit(500),
    ]);

    await Promise.all([
      admin.from('user_data_exports').insert({
        user_id: user.id,
        status: 'ready',
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
      }),
      admin.from('audit_logs').insert({
        user_id: user.id,
        event_type: 'data_export_requested',
        summary: 'User exported personal workspace data (credentials excluded).',
      }),
    ]);

    const exportBundle = sanitizeForExport({
      schemaVersion: '1.1',
      exportedAt: new Date().toISOString(),
      note: 'OAuth tokens, encrypted credentials, IVs, webhook secrets, and MFA secrets are strictly excluded.',
      profile: profile.data,
      preferences: prefs.data,
      connectedAccounts: accounts.data ?? [],
      conversations: conversations.data ?? [],
      messages: messages.data ?? [],
      tasks: tasks.data ?? [],
      approvals: approvals.data ?? [],
      rememberedPermissions: rememberedPermissions.data ?? [],
      memories: memories.data ?? [],
      automations: automations.data ?? [],
      documentsMetadata: documents.data ?? [],
      notifications: notifications.data ?? [],
      auditLogs: audit.data ?? [],
    });

    return jsonResponse(req, exportBundle);
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(req, 'Failed to export user data.', code === 'UNAUTHORIZED' ? 401 : 500, code);
  }
});
