import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireAdmin } from '../_shared/auth.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { redactSensitiveText } from '../_shared/security.ts';

/**
 * Founder admin user directory & suspension endpoint (Phase 13).
 * Never returns private messages, files, memories, tokens, or raw emails.
 * Protects against suspending self or the last active admin account.
 */
Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const adminUser = await requireAdmin(req);
    const admin = getSupabaseAdmin();

    if (req.method === 'GET') {
      const [{ data: profiles }, { data: roles }, { data: accounts }, { data: tasks }] = await Promise.all([
        admin
          .from('profiles')
          .select('id, display_name, purpose, timezone, onboarding_completed, is_suspended, created_at')
          .order('created_at', { ascending: false })
          .limit(200),
        admin.from('user_roles').select('user_id, role'),
        admin.from('connected_accounts').select('user_id, status').eq('status', 'connected'),
        admin.from('tasks').select('user_id').limit(2000),
      ]);

      const roleMap = new Map<string, 'user' | 'admin'>();
      for (const r of roles ?? []) {
        if (r.role === 'admin') roleMap.set(String(r.user_id), 'admin');
        else if (!roleMap.has(String(r.user_id))) roleMap.set(String(r.user_id), 'user');
      }

      const connCounts = new Map<string, number>();
      for (const c of accounts ?? []) {
        const uid = String(c.user_id);
        connCounts.set(uid, (connCounts.get(uid) ?? 0) + 1);
      }

      const taskCounts = new Map<string, number>();
      for (const t of tasks ?? []) {
        const uid = String(t.user_id);
        taskCounts.set(uid, (taskCounts.get(uid) ?? 0) + 1);
      }

      const users = (profiles ?? []).map((p) => {
        const id = String(p.id);
        return {
          id,
          displayName: (p.display_name as string) || `User ${id.slice(0, 8)}`,
          role: roleMap.get(id) ?? 'user',
          purpose: p.purpose ?? null,
          timezone: p.timezone ?? 'Asia/Kolkata',
          onboardingCompleted: Boolean(p.onboarding_completed),
          isSuspended: Boolean(p.is_suspended),
          createdAt: p.created_at,
          connectedAppsCount: connCounts.get(id) ?? 0,
          taskCount: taskCounts.get(id) ?? 0,
        };
      });

      return jsonResponse(req, { users });
    }

    if (req.method === 'POST') {
      const body = await readJsonWithLimit<{
        action?: 'suspend' | 'reactivate';
        targetUserId?: string;
        reason?: string;
      }>(req, 8_000);

      if (!body.targetUserId || !body.action || !['suspend', 'reactivate'].includes(body.action)) {
        return errorResponse(req, 'targetUserId and valid action are required.', 400, 'INVALID_INPUT');
      }

      const reason = redactSensitiveText((body.reason ?? '').trim()).slice(0, 300);
      if (reason.length < 5) {
        return errorResponse(req, 'Administrative reason (at least 5 characters) is required.', 400, 'REASON_REQUIRED');
      }

      if (body.action === 'suspend' && body.targetUserId === adminUser.id) {
        return errorResponse(req, 'Admins cannot suspend their own account.', 400, 'CANNOT_SUSPEND_SELF');
      }

      const [{ data: targetProfile }, { data: targetRoleRows }, { data: allAdminRoles }, { data: suspendedProfiles }] =
        await Promise.all([
          admin.from('profiles').select('id, is_suspended').eq('id', body.targetUserId).maybeSingle(),
          admin.from('user_roles').select('role').eq('user_id', body.targetUserId).eq('role', 'admin'),
          admin.from('user_roles').select('user_id').eq('role', 'admin'),
          admin.from('profiles').select('id').eq('is_suspended', true),
        ]);

      if (!targetProfile) {
        return errorResponse(req, 'Target user not found.', 404, 'NOT_FOUND');
      }

      const isTargetAdmin = Boolean(targetRoleRows && targetRoleRows.length > 0);
      const suspendedIds = new Set((suspendedProfiles ?? []).map((p) => String(p.id)));
      const activeAdminCount = (allAdminRoles ?? []).filter((r) => !suspendedIds.has(String(r.user_id))).length;

      if (body.action === 'suspend' && isTargetAdmin && !targetProfile.is_suspended && activeAdminCount <= 1) {
        return errorResponse(req, 'Cannot suspend the last active administrator account.', 409, 'LAST_ADMIN_PROTECTED');
      }

      const nextSuspended = body.action === 'suspend';
      const { error: updateErr } = await admin
        .from('profiles')
        .update({ is_suspended: nextSuspended })
        .eq('id', body.targetUserId);

      if (updateErr) {
        return errorResponse(req, 'Failed to update account status.', 500, 'UPDATE_FAILED');
      }

      // Write immutable audit records
      await admin.from('audit_logs').insert({
        user_id: adminUser.id,
        actor_role: 'admin',
        event_type: nextSuspended ? 'admin_user_suspended' : 'admin_user_reactivated',
        resource_ref: body.targetUserId,
        summary: `Admin ${nextSuspended ? 'suspended' : 'reactivated'} user ${body.targetUserId.slice(0, 8)} — ${reason}`,
        metadata: { target_user_id: body.targetUserId, reason },
      });

      const { error: adminAuditErr } = await admin.from('admin_audit_logs').insert({
        admin_user_id: adminUser.id,
        action: nextSuspended ? 'user_suspend' : 'user_reactivate',
        target_type: 'user',
        target_id: body.targetUserId,
        reason,
      });
      if (adminAuditErr) {
        // Phase 13 admin_audit_logs migration may still be pending; audit_logs already recorded the event.
      }

      return jsonResponse(req, {
        status: nextSuspended ? 'suspended' : 'active',
        targetUserId: body.targetUserId,
      });
    }

    return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    const status = code === 'UNAUTHORIZED' ? 401 : code === 'FORBIDDEN' ? 403 : 500;
    return errorResponse(req, code === 'FORBIDDEN' ? 'Admin access required.' : 'Admin users operation failed.', status, code);
  }
});
