import { getSupabaseAdmin } from '../supabaseAdmin.ts';
import { canonicalPayloadHash } from '../crypto.ts';
import type { ToolDefinition } from '../tools/registry.ts';

export type PermissionOutcome = 'allow' | 'require_approval' | 'deny';

export async function evaluatePermission(
  userId: string,
  tool: ToolDefinition,
  connectedAccountId: string | null,
  args: Record<string, unknown>,
  options?: { requireFreshApproval?: boolean },
): Promise<{ outcome: PermissionOutcome; reason: string }> {
  // Risk 3 & 4 ALWAYS require fresh explicit human approval bound to payload hash
  if (tool.riskLevel >= 3) {
    return {
      outcome: 'require_approval',
      reason: `Risk level ${tool.riskLevel} actions require explicit confirmation of exact content and destination.`,
    };
  }

  const admin = getSupabaseAdmin();
  let query = admin
    .from('remembered_permissions')
    .select('decision, recipient_scope, expires_at')
    .eq('user_id', userId)
    .eq('tool_id', tool.id)
    .is('revoked_at', null);

  if (connectedAccountId) {
    query = query.or(`connected_account_id.eq.${connectedAccountId},connected_account_id.is.null`);
  }

  const { data: rules } = await query;
  const nowIso = new Date().toISOString();
  const activeRules = (rules ?? []).filter((r) => !r.expires_at || r.expires_at > nowIso);

  if (activeRules.some((r) => r.decision === 'deny')) {
    return { outcome: 'deny', reason: `Blocked by your remembered permission rule for ${tool.id}.` };
  }

  // Always honor an explicit user request for fresh approval on non-read actions,
  // even when a remembered low-risk "allow" rule exists.
  if (options?.requireFreshApproval && tool.actionType !== 'read') {
    return {
      outcome: 'require_approval',
      reason: `You explicitly requested fresh approval before executing "${tool.id}".`,
    };
  }

  if (activeRules.some((r) => r.decision === 'ask')) {
    return { outcome: 'require_approval', reason: `You configured "${tool.id}" to always ask before running.` };
  }

  if (activeRules.some((r) => r.decision === 'allow')) {
    // Narrow check: if recipient_scope is specified, validate target recipient
    const to = typeof args.to === 'string' ? args.to : null;
    const scopedRule = activeRules.find(
      (r) => r.decision === 'allow' && Array.isArray(r.recipient_scope) && r.recipient_scope.length > 0,
    );
    if (scopedRule && to && !scopedRule.recipient_scope.includes(to)) {
      return {
        outcome: 'require_approval',
        reason: `Recipient "${to}" falls outside your remembered permission scope.`,
      };
    }
    return { outcome: 'allow', reason: `Allowed by remembered permission for ${tool.id}.` };
  }

  if (tool.requiresApprovalByDefault) {
    return {
      outcome: 'require_approval',
      reason: `Action "${tool.id}" modifies external state and requires your approval.`,
    };
  }

  return { outcome: 'allow', reason: 'Low-risk read action on connected account.' };
}

export async function createApprovalRecord(params: {
  userId: string;
  taskId: string;
  taskStepId: string | null;
  tool: ToolDefinition;
  connectedAccountId: string | null;
  title: string;
  description: string;
  payload: Record<string, unknown>;
  ttlMinutes?: number;
}): Promise<{ approvalId: string; payloadHash: string }> {
  const admin = getSupabaseAdmin();
  const payloadHash = await canonicalPayloadHash(params.payload);
  const expiresAt = new Date(Date.now() + (params.ttlMinutes ?? 30) * 60_000).toISOString();

  const { data, error } = await admin
    .from('approvals')
    .insert({
      user_id: params.userId,
      task_id: params.taskId,
      task_step_id: params.taskStepId,
      provider: params.tool.provider,
      connected_account_id: params.connectedAccountId,
      tool_id: params.tool.id,
      action_type: params.tool.actionType,
      title: params.title,
      description: params.description,
      risk_level: params.tool.riskLevel,
      payload: params.payload,
      payload_hash: payloadHash,
      status: 'pending',
      expires_at: expiresAt,
    })
    .select('id')
    .single();

  if (error || !data) {
    const pgCode = (error as { code?: string } | null)?.code;
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        component: 'agentx-edge',
        provider: 'supabase',
        stage: 'create_approval_record',
        toolId: params.tool.id,
        errorCategory: 'db_error',
        pgCode: pgCode ?? 'UNKNOWN',
        ok: false,
      }),
    );
    throw new Error(`FAILED_TO_CREATE_APPROVAL${pgCode ? `:${pgCode}` : ''}`);
  }

  // Create in-app notification (best-effort; approval record itself is already persisted)
  const { error: notifErr } = await admin.from('notifications').insert({
    user_id: params.userId,
    category: 'approval_required',
    title: `Approval needed: ${params.title}`,
    body: params.description.slice(0, 200),
    action_url: '/app/approvals',
  });
  if (notifErr) {
    console.warn(
      JSON.stringify({
        ts: new Date().toISOString(),
        component: 'agentx-edge',
        provider: 'supabase',
        stage: 'approval_notification_insert',
        ok: false,
      }),
    );
  }

  return { approvalId: data.id as string, payloadHash };
}
