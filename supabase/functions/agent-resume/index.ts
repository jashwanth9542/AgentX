import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireActiveAuth } from '../_shared/auth.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { executeTool } from '../_shared/ai/orchestrator.ts';
import { canonicalPayloadHash } from '../_shared/crypto.ts';
import { redactSensitiveText } from '../_shared/security.ts';
import { classifyProviderFailure, logDiagnostic, resolveCorrelationId } from '../_shared/diagnostics.ts';

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');
  const correlationId = resolveCorrelationId(req);
  const startedAt = Date.now();

  try {
    const user = await requireActiveAuth(req);
    const body = await readJsonWithLimit<{ approvalId?: string }>(req, 16_000);
    if (!body.approvalId) return errorResponse(req, 'approvalId is required.', 400, 'INVALID_INPUT');

    const admin = getSupabaseAdmin();
    const { data: approval } = await admin
      .from('approvals')
      .select('*')
      .eq('id', body.approvalId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!approval) return errorResponse(req, 'Approval not found.', 404, 'NOT_FOUND');
    if (approval.status !== 'approved') {
      return errorResponse(req, 'Approval is not in approved state.', 409, 'INVALID_STATE');
    }
    if (approval.expires_at && new Date(approval.expires_at as string) < new Date()) {
      return errorResponse(req, 'Approval expired before execution.', 409, 'APPROVAL_EXPIRED');
    }
    if (approval.executed_at) {
      return errorResponse(req, 'This approval has already been executed.', 409, 'ALREADY_EXECUTED');
    }

    const currentHash = await canonicalPayloadHash(approval.payload as Record<string, unknown>);
    if (currentHash !== approval.payload_hash) {
      await admin.from('audit_logs').insert({
        user_id: user.id,
        event_type: 'security_payload_mismatch',
        provider: approval.provider,
        resource_ref: approval.id,
        summary: `Blocked execution of ${approval.tool_id}: payload hash mismatch.`,
      });
      return errorResponse(req, 'Approval payload integrity check failed.', 409, 'PAYLOAD_MISMATCH');
    }

    // Atomic single-execution claim prevents replay attacks (works even with concurrent requests)
    const { data: claimedTask, error: claimErr } = await admin
      .from('tasks')
      .update({ status: 'running', started_at: new Date().toISOString() })
      .eq('id', approval.task_id)
      .eq('user_id', user.id)
      .eq('status', 'waiting_for_approval')
      .select('id')
      .maybeSingle();

    if (claimErr || !claimedTask) {
      return errorResponse(
        req,
        'Task is already executing, completed, or cancelled. Duplicate execution blocked.',
        409,
        'ALREADY_CLAIMED',
      );
    }

    const account = approval.connected_account_id
      ? (
          await admin
            .from('connected_accounts')
            .select('id, provider, account_label, account_identity, is_default, status, granted_scopes')
            .eq('id', approval.connected_account_id)
            .eq('user_id', user.id)
            .maybeSingle()
        ).data
      : null;

    let output: Record<string, unknown>;
    try {
      output = await executeTool(
        user.id,
        approval.tool_id as string,
        approval.payload as Record<string, unknown>,
        account,
        { correlationId },
      );
    } catch (execErr) {
      const classified = classifyProviderFailure(String(approval.provider ?? 'unknown'), execErr);
      const safeErr = redactSensitiveText(classified.safeMessage);
      logDiagnostic({
        correlationId,
        provider: String(approval.provider ?? 'unknown'),
        toolId: String(approval.tool_id ?? ''),
        stage: 'agent_resume_tool_error',
        httpStatus: classified.httpStatus,
        errorCategory: classified.category,
        durationMs: Date.now() - startedAt,
        ok: false,
      });
      await admin
        .from('tasks')
        .update({ status: 'failed', error_message: safeErr, completed_at: new Date().toISOString() })
        .eq('id', approval.task_id)
        .eq('user_id', user.id);
      if (approval.task_step_id) {
        await admin
          .from('task_steps')
          .update({ status: 'failed', error_message: safeErr, completed_at: new Date().toISOString() })
          .eq('id', approval.task_step_id);
      }
      await admin.from('audit_logs').insert({
        user_id: user.id,
        event_type: 'approved_action_error',
        provider: approval.provider,
        resource_ref: approval.id,
        summary: `Approved action ${approval.tool_id} failed.`,
      });
      return errorResponse(req, safeErr, 502, 'TOOL_EXECUTION_FAILED', {
        correlationId,
        errorCategory: classified.category,
        requiresReconnect: classified.requiresReconnect,
      });
    }

    const nowIso = new Date().toISOString();
    // Best-effort executed_at stamp (present after Phase 12 migration is applied)
    await admin
      .from('approvals')
      .update({ executed_at: nowIso })
      .eq('id', approval.id)
      .eq('user_id', user.id);

    if (approval.task_step_id) {
      await admin
        .from('task_steps')
        .update({ status: 'completed', result_summary: 'Executed after approval', completed_at: nowIso })
        .eq('id', approval.task_step_id);
    }

    await admin
      .from('tasks')
      .update({
        status: 'completed',
        summary: `Approved action ${approval.tool_id} executed.`,
        result: output,
        completed_at: nowIso,
      })
      .eq('id', approval.task_id)
      .eq('user_id', user.id);

    await admin.from('audit_logs').insert({
      user_id: user.id,
      event_type: 'approved_action_executed',
      provider: approval.provider,
      resource_ref: approval.id,
      summary: `Executed approved ${approval.tool_id}.`,
    });

    return jsonResponse(req, { status: 'completed', output });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    const status = code === 'UNAUTHORIZED' ? 401 : code === 'ACCOUNT_SUSPENDED' ? 403 : 500;
    return errorResponse(req, code === 'ACCOUNT_SUSPENDED' ? 'Account is suspended.' : 'Failed to resume approved task.', status, code);
  }
});
