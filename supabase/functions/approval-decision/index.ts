import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireActiveAuth } from '../_shared/auth.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { canonicalPayloadHash } from '../_shared/crypto.ts';
import { redactSensitiveText } from '../_shared/security.ts';
import { logDiagnostic, resolveCorrelationId } from '../_shared/diagnostics.ts';

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');

  const correlationId = resolveCorrelationId(req);
  const startedAt = Date.now();

  try {
    const user = await requireActiveAuth(req);
    const body = await readJsonWithLimit<{
      approvalId?: string;
      decision?: 'approve' | 'reject' | 'edit';
      remember?: boolean;
      editedPayload?: Record<string, unknown>;
      note?: string;
    }>(req, 32_000);

    if (!body.approvalId || !body.decision || !['approve', 'reject', 'edit'].includes(body.decision)) {
      return errorResponse(req, 'Valid approvalId and decision are required.', 400, 'INVALID_INPUT');
    }

    const admin = getSupabaseAdmin();
    const { data: approval } = await admin
      .from('approvals')
      .select('*')
      .eq('id', body.approvalId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!approval) return errorResponse(req, 'Approval request not found.', 404, 'NOT_FOUND');
    if (approval.status !== 'pending') {
      return errorResponse(req, 'Approval already processed or cancelled.', 409, 'ALREADY_DECIDED');
    }
    if (approval.expires_at && new Date(approval.expires_at as string) < new Date()) {
      await admin
        .from('approvals')
        .update({ status: 'expired' })
        .eq('id', approval.id)
        .eq('user_id', user.id)
        .eq('status', 'pending');
      return errorResponse(req, 'Approval request has expired.', 409, 'APPROVAL_EXPIRED');
    }

    const safeNote = body.note ? redactSensitiveText(body.note).slice(0, 500) : null;

    if (body.decision === 'edit') {
      if (!body.editedPayload || typeof body.editedPayload !== 'object' || Array.isArray(body.editedPayload)) {
        return errorResponse(req, 'editedPayload object is required for edit decision.', 400, 'INVALID_INPUT');
      }
      // Editing invalidates the prior payload hash and requires a fresh explicit approval
      const newHash = await canonicalPayloadHash(body.editedPayload);
      const { data: edited, error: editErr } = await admin
        .from('approvals')
        .update({
          payload: body.editedPayload,
          payload_hash: newHash,
          status: 'pending',
          decision_note: safeNote ?? 'Proposal edited; re-confirmation required.',
        })
        .eq('id', approval.id)
        .eq('user_id', user.id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();

      if (editErr || !edited) {
        return errorResponse(req, 'Approval could not be updated because its state changed.', 409, 'STATE_CONFLICT');
      }
      await admin.from('audit_logs').insert({
        user_id: user.id,
        event_type: 'approval_edited',
        provider: approval.provider,
        resource_ref: approval.id,
        summary: `User edited ${approval.tool_id}; re-approval required.`,
      });
      return jsonResponse(req, { status: 'edited_requires_reapproval', approvalId: approval.id, payloadHash: newHash });
    }

    const newStatus = body.decision === 'approve' ? 'approved' : 'rejected';
    // Atomic state transition prevents race conditions / double approvals
    const { data: updated, error: updateErr } = await admin
      .from('approvals')
      .update({
        status: newStatus,
        decision_note: safeNote,
        decided_at: new Date().toISOString(),
      })
      .eq('id', approval.id)
      .eq('user_id', user.id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();

    if (updateErr || !updated) {
      return errorResponse(req, 'Approval was already decided or modified.', 409, 'ALREADY_DECIDED');
    }

    // Only allow remembered permission for Risk 1 & 2 (Risk 3 & 4 ALWAYS require fresh confirmation)
    if (body.decision === 'approve' && body.remember && Number(approval.risk_level) <= 2) {
      const { error: remErr } = await admin.from('remembered_permissions').insert({
        user_id: user.id,
        provider: approval.provider,
        connected_account_id: approval.connected_account_id,
        tool_id: approval.tool_id,
        action_type: approval.action_type,
        decision: 'allow',
        expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      });
      if (remErr) {
        logDiagnostic({
          correlationId,
          provider: String(approval.provider ?? 'supabase'),
          toolId: String(approval.tool_id ?? ''),
          stage: 'remembered_permission_insert_failed',
          durationMs: Date.now() - startedAt,
          ok: false,
        });
      }
    }

    if (body.decision === 'reject') {
      await admin
        .from('tasks')
        .update({
          status: 'cancelled',
          summary: `Action rejected by user: ${approval.tool_id}`,
          completed_at: new Date().toISOString(),
        })
        .eq('id', approval.task_id)
        .eq('user_id', user.id);
    }

    await admin.from('audit_logs').insert({
      user_id: user.id,
      event_type: `approval_${newStatus}`,
      provider: approval.provider,
      resource_ref: approval.id,
      summary: `User ${newStatus} ${approval.tool_id}.`,
    });

    logDiagnostic({
      correlationId,
      provider: String(approval.provider ?? 'agentx'),
      toolId: String(approval.tool_id ?? ''),
      stage: `approval_decision_${newStatus}`,
      httpStatus: 200,
      durationMs: Date.now() - startedAt,
      ok: true,
    });

    return jsonResponse(req, { status: newStatus, approvalId: approval.id, correlationId });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    const status = code === 'UNAUTHORIZED' ? 401 : code === 'ACCOUNT_SUSPENDED' ? 403 : 500;
    logDiagnostic({
      correlationId,
      provider: 'agentx',
      stage: 'approval_decision_error',
      httpStatus: status,
      errorCategory: code === 'UNAUTHORIZED' || code === 'ACCOUNT_SUSPENDED' ? 'auth_expired' : 'unknown',
      durationMs: Date.now() - startedAt,
      ok: false,
    });
    return errorResponse(
      req,
      code === 'ACCOUNT_SUSPENDED' ? 'Account is suspended.' : 'Failed to record approval decision.',
      status,
      code,
      { correlationId },
    );
  }
});
