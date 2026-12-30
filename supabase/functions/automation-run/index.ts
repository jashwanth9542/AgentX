import { errorResponse, jsonResponse } from '../_shared/http.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { timingSafeEqualString } from '../_shared/security.ts';
import { evaluateWorkerAutomationGate } from '../_shared/scheduling.ts';
import { executeTool } from '../_shared/ai/orchestrator.ts';
import { createApprovalRecord, evaluatePermission } from '../_shared/permissions/engine.ts';
import {
  type AutomationExecutionDeps,
  executeAutomationPlan,
  type ExistingRunSnapshot,
  type PersistedAutomationStep,
} from '../_shared/automationExecutor.ts';
import type { DeviceRecord } from '../_shared/intelligence/deviceCompanion.ts';

/**
 * Durable automation worker (triggered by pg_cron).
 *
 * Uses atomic claim RPC (`claim_due_automation_jobs`) with leases, exponential
 * backoff, dead-letter handling, suspended-user guard, final-occurrence gate
 * (runs scheduler-paused one-time jobs while keeping manually paused automations
 * blocked), and `executeAutomationPlan` for genuine authorized read-only
 * execution, formal approval creation, device action queuing, credential expiry
 * pausing, replay-safe step checkpointing, and honest status reporting.
 */
Deno.serve(async (req) => {
  const cronSecret = Deno.env.get('AUTOMATION_CRON_SECRET');
  const provided = req.headers.get('x-cron-secret') ?? '';
  if (!cronSecret || !provided || !timingSafeEqualString(provided, cronSecret)) {
    return errorResponse(req, 'Unauthorized scheduler invocation.', 401, 'UNAUTHORIZED');
  }

  const admin = getSupabaseAdmin();
  const leaseOwner = `worker-${crypto.randomUUID().slice(0, 8)}`;

  const { data: jobs, error: claimErr } = await admin.rpc('claim_due_automation_jobs', {
    p_lease_owner: leaseOwner,
    p_batch_size: 10,
    p_lease_seconds: 300,
  });

  if (claimErr) {
    return errorResponse(req, 'Failed to claim due automation jobs.', 500, 'CLAIM_FAILED');
  }

  const deps: AutomationExecutionDeps = {
    async getConnectedAccount(userId, provider) {
      const { data } = await admin
        .from('connected_accounts')
        .select('id, provider, account_label, account_identity, is_default, status, granted_scopes')
        .eq('user_id', userId)
        .eq('provider', provider)
        .eq('status', 'connected')
        .order('is_default', { ascending: false })
        .limit(1)
        .maybeSingle();
      return data ?? null;
    },
    evaluatePermission,
    async ensureApprovalTask(params) {
      const { data: existing } = await admin
        .from('tasks')
        .select('id')
        .eq('user_id', params.userId)
        .eq('idempotency_key', `auto_task:${params.idempotencyKey}`)
        .maybeSingle();
      if (existing?.id) return String(existing.id);
      const { data, error } = await admin
        .from('tasks')
        .insert({
          user_id: params.userId,
          command: params.command.slice(0, 8000),
          status: 'waiting_for_approval',
          idempotency_key: `auto_task:${params.idempotencyKey}`,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`TASK_CREATE_FAILED:${(error as { code?: string } | null)?.code ?? 'DB'}`);
      }
      return String(data.id);
    },
    createApprovalRecord,
    executeTool,
    async getDeviceForUser(userId, deviceId, capability) {
      if (deviceId) {
        const { data } = await admin
          .from('user_devices')
          .select('id, user_id, device_name, platform, capabilities, status, last_active_at')
          .eq('id', deviceId)
          .maybeSingle();
        return (data as DeviceRecord | null) ?? null;
      }
      const { data } = await admin
        .from('user_devices')
        .select('id, user_id, device_name, platform, capabilities, status, last_active_at')
        .eq('user_id', userId)
        .eq('status', 'active')
        .order('last_active_at', { ascending: false })
        .limit(10);
      const rows = (data ?? []) as DeviceRecord[];
      if (capability) {
        const match = rows.find((r) => Array.isArray(r.capabilities) && r.capabilities.includes(capability));
        if (match) return match;
      }
      return rows[0] ?? null;
    },
    async queueDeviceAction(params) {
      const { data, error } = await admin
        .from('device_actions')
        .insert({
          user_id: params.userId,
          device_id: params.deviceId,
          task_id: params.taskId,
          approval_id: params.approvalId,
          action_type: params.actionType,
          parameters: params.parameters,
          requires_approval: params.requiresApproval,
          expires_at: params.expiresAt,
          status: params.status,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`DEVICE_ACTION_QUEUE_FAILED:${(error as { code?: string } | null)?.code ?? 'DB'}`);
      }
      return { id: String(data.id) };
    },
    async persistRunProgress(params) {
      const { data, error } = await admin
        .from('automation_runs')
        .upsert(
          {
            automation_id: params.automationId,
            user_id: params.userId,
            idempotency_key: params.idempotencyKey,
            status: params.status,
            retry_count: params.retryCount,
            duration_ms: params.durationMs,
            tools_used: params.toolsUsed,
            providers_used: params.providersUsed,
            completed_steps: params.completedSteps,
            task_id: params.taskId,
            pending_approval_id: params.pendingApprovalId,
            result_summary: params.resultSummary,
            error_message: params.errorMessage,
            completed_at: params.completedAt,
          },
          { onConflict: 'automation_id,idempotency_key' },
        )
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`RUN_PERSIST_FAILED:${(error as { code?: string } | null)?.code ?? 'DB'}`);
      }
      return { id: String(data.id) };
    },
    async isCancelledOrManuallyPaused(jobId, automationId, userId) {
      const [{ data: j }, { data: a }] = await Promise.all([
        admin.from('automation_jobs').select('status').eq('id', jobId).maybeSingle(),
        admin
          .from('automations')
          .select('status, pause_reason')
          .eq('id', automationId)
          .eq('user_id', userId)
          .maybeSingle(),
      ]);
      if (!j || j.status === 'cancelled') return true;
      if (!a) return true;
      if (a.status === 'paused' && a.pause_reason !== 'final_schedule_enqueued') return true;
      return false;
    },
  };

  const outcomes: Array<{ jobId: string; status: string; reason?: string }> = [];

  for (const job of (jobs ?? []) as Array<{
    id: string;
    automation_id: string;
    user_id: string;
    idempotency_key: string;
    is_final_occurrence?: boolean | null;
    attempts: number;
    max_attempts: number;
  }>) {
    let gateIsFinal = false;
    try {
      const [{ data: profile }, { data: auto }, { data: existingRun }] = await Promise.all([
        admin.from('profiles').select('is_suspended').eq('id', job.user_id).maybeSingle(),
        admin
          .from('automations')
          .select('*')
          .eq('id', job.automation_id)
          .eq('user_id', job.user_id)
          .maybeSingle(),
        admin
          .from('automation_runs')
          .select('id, task_id, pending_approval_id, completed_steps, tools_used, providers_used')
          .eq('automation_id', job.automation_id)
          .eq('idempotency_key', job.idempotency_key)
          .eq('user_id', job.user_id)
          .maybeSingle(),
      ]);

      if (profile?.is_suspended) {
        await admin.from('automation_jobs').update({ status: 'cancelled', last_error: 'account_suspended' }).eq('id', job.id);
        outcomes.push({ jobId: job.id, status: 'cancelled', reason: 'account_suspended' });
        continue;
      }

      const gate = evaluateWorkerAutomationGate(auto, job);
      if (!gate.allowed) {
        await admin.from('automation_jobs').update({ status: 'cancelled', last_error: gate.reason }).eq('id', job.id);
        outcomes.push({ jobId: job.id, status: 'cancelled', reason: gate.reason });
        continue;
      }
      gateIsFinal = gate.isFinalOccurrence;

      // Pre-flight check on automation-level required providers
      const requiredProviders = Array.isArray(auto!.providers) ? (auto!.providers as string[]) : [];
      if (requiredProviders.length > 0) {
        const { data: connectedRows } = await admin
          .from('connected_accounts')
          .select('provider')
          .eq('user_id', job.user_id)
          .eq('status', 'connected')
          .in('provider', requiredProviders);
        const connectedSet = new Set((connectedRows ?? []).map((r) => String(r.provider)));
        const missing = requiredProviders.filter((p) => !connectedSet.has(p));
        if (missing.length > 0) {
          await admin
            .from('automations')
            .update({ status: 'paused', pause_reason: 'missing_provider' })
            .eq('id', auto!.id);
          await admin
            .from('automation_jobs')
            .update({ status: 'cancelled', last_error: `missing_provider:${missing.join(',')}` })
            .eq('id', job.id);
          await deps.persistRunProgress({
            automationId: auto!.id,
            userId: job.user_id,
            idempotencyKey: job.idempotency_key,
            status: 'waiting_connection',
            retryCount: Math.max(0, job.attempts - 1),
            durationMs: 0,
            toolsUsed: [],
            providersUsed: missing,
            completedSteps: (existingRun?.completed_steps as PersistedAutomationStep[] | null) ?? [],
            taskId: existingRun?.task_id ?? null,
            pendingApprovalId: existingRun?.pending_approval_id ?? null,
            resultSummary: `Paused because required integration(s) are disconnected: ${missing.join(', ')}`,
            errorMessage: `missing_provider:${missing.join(',')}`,
            completedAt: new Date().toISOString(),
          });
          await admin.from('notifications').insert({
            user_id: job.user_id,
            category: 'integration_disconnected',
            title: `Automation paused: ${String(auto!.name)}`,
            body: `Reconnect ${missing.join(', ')} before resuming this schedule.`,
            action_url: '/app/integrations',
            dedupe_key: `auto_disc:${auto!.id}:${job.idempotency_key}`,
          });
          outcomes.push({ jobId: job.id, status: 'waiting_connection', reason: missing.join(',') });
          continue;
        }
      }

      const execResult = await executeAutomationPlan({
        jobId: job.id,
        automation: {
          id: String(auto!.id),
          user_id: String(auto!.user_id),
          name: String(auto!.name),
          action_plan: auto!.action_plan,
          providers: auto!.providers,
        },
        idempotencyKey: job.idempotency_key,
        attempts: job.attempts,
        existingRun: existingRun as ExistingRunSnapshot | null,
        deps: { ...deps, correlationId: `auto-${job.id.slice(0, 8)}` },
      });

      if (execResult.shouldRetry && job.attempts < job.max_attempts) {
        await admin
          .from('automation_jobs')
          .update({
            status: 'pending',
            last_error: (execResult.errorMessage ?? 'TRANSIENT_ERROR').slice(0, 240),
            lease_owner: null,
            lease_expires_at: null,
            scheduled_for: new Date(Date.now() + Math.pow(2, job.attempts) * 60_000).toISOString(),
          })
          .eq('id', job.id);
        outcomes.push({ jobId: job.id, status: 'retrying', reason: execResult.errorMessage ?? undefined });
        continue;
      }

      if (execResult.status === 'waiting_connection' && execResult.missingProvider) {
        await admin
          .from('automations')
          .update({ status: 'paused', pause_reason: 'missing_provider' })
          .eq('id', auto!.id);
        await admin.from('notifications').insert({
          user_id: job.user_id,
          category: 'integration_disconnected',
          title: `Automation paused: ${String(auto!.name)}`,
          body: `Reconnect ${execResult.missingProvider} before resuming this schedule.`,
          action_url: '/app/integrations',
          dedupe_key: `auto_disc:${auto!.id}:${job.idempotency_key}`,
        });
        await admin
          .from('automation_jobs')
          .update({ status: 'cancelled', last_error: `missing_provider:${execResult.missingProvider}` })
          .eq('id', job.id);
        outcomes.push({ jobId: job.id, status: 'waiting_connection', reason: execResult.missingProvider });
        continue;
      }

      const autoUpdate: Record<string, unknown> = {
        last_run_at: new Date().toISOString(),
        last_result_summary: execResult.summary,
      };
      if (gateIsFinal) {
        autoUpdate.pause_reason = 'completed_one_time';
      }
      await admin.from('automations').update(autoUpdate).eq('id', auto!.id);

      if (execResult.status === 'waiting_approval') {
        await admin.from('notifications').insert({
          user_id: job.user_id,
          category: 'approval_required',
          title: `Approval needed: ${String(auto!.name)}`,
          body: execResult.summary,
          action_url: '/app/approvals',
          dedupe_key: `auto_appr:${auto!.id}:${job.idempotency_key}`,
        });
      } else if (execResult.status !== 'cancelled') {
        await admin.from('notifications').insert({
          user_id: job.user_id,
          category: execResult.status === 'failed' ? 'task_failed' : 'automation_completed',
          title: execResult.status === 'completed'
            ? `Automation completed: ${String(auto!.name)}`
            : execResult.status === 'failed'
              ? `Automation failed: ${String(auto!.name)}`
              : `Automation finished (${execResult.status.replace('_', ' ')}): ${String(auto!.name)}`,
          body: execResult.summary,
          action_url: `/app/automations/${auto!.id}`,
          dedupe_key: `auto_run:${auto!.id}:${job.idempotency_key}`,
        });
      }

      const finalJobStatus = execResult.status === 'cancelled'
        ? 'cancelled'
        : execResult.status === 'failed' && execResult.shouldRetry
          ? 'dead_letter'
          : 'completed';
      await admin.from('automation_jobs').update({ status: finalJobStatus }).eq('id', job.id);
      outcomes.push({ jobId: job.id, status: execResult.status, reason: execResult.runId ?? undefined });
    } catch (err) {
      const msg = err instanceof Error ? err.message.slice(0, 240) : 'UNKNOWN_ERROR';
      const deadLetter = job.attempts >= job.max_attempts;
      if (deadLetter && gateIsFinal) {
        await admin
          .from('automations')
          .update({ pause_reason: 'error' })
          .eq('id', job.automation_id)
          .eq('pause_reason', 'final_schedule_enqueued');
      }
      await admin
        .from('automation_jobs')
        .update({
          status: deadLetter ? 'dead_letter' : 'pending',
          last_error: msg,
          lease_owner: null,
          lease_expires_at: null,
          scheduled_for: deadLetter
            ? new Date().toISOString()
            : new Date(Date.now() + Math.pow(2, job.attempts) * 60_000).toISOString(),
        })
        .eq('id', job.id);
      outcomes.push({ jobId: job.id, status: deadLetter ? 'dead_letter' : 'retrying', reason: msg });
    }
  }

  return jsonResponse(req, { leaseOwner, processedCount: outcomes.length, outcomes });
});
