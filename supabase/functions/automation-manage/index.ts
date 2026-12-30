import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireAuth } from '../_shared/auth.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { computeNextAutomationRunAt, safeTimezone } from '../_shared/scheduling.ts';

function isValidCron(expr: string): boolean {
  const parts = expr.trim().split(/\s+/);
  return parts.length === 5 && parts.every((p) => /^(\*(\/[1-9]\d*)?|\d+(-\d+)?(,\d+(-\d+)?)*(\/[1-9]\d*)?)$/.test(p));
}

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');

  try {
    const user = await requireAuth(req);
    const body = await readJsonWithLimit<{
      action?: 'create' | 'update' | 'duplicate' | 'pause' | 'resume' | 'delete' | 'run_now' | 'list_runs';
      automationId?: string;
      name?: string;
      description?: string;
      naturalLanguageTrigger?: string;
      automationType?: string;
      triggerType?: string;
      frequency?: string;
      cronExpression?: string | null;
      executionTime?: string;
      timezone?: string;
      providers?: string[];
      actionPlan?: unknown[];
      approvalPolicy?: 'always_ask' | 'remembered_low_risk';
      outputDestination?: string;
      notificationPreference?: string;
      retryPolicy?: { maxAttempts: number; backoffSeconds: number };
    }>(req, 32_000);

    const admin = getSupabaseAdmin();

    if (body.action === 'create' || body.action === 'update') {
      if (!body.name || !body.naturalLanguageTrigger) {
        return errorResponse(req, 'name and naturalLanguageTrigger are required.', 400, 'INVALID_INPUT');
      }
      if (body.cronExpression && !isValidCron(body.cronExpression)) {
        return errorResponse(req, 'Invalid 5-field cron expression.', 400, 'INVALID_CRON');
      }
      const payload = {
        name: body.name.trim().slice(0, 120),
        description: body.description?.slice(0, 500) ?? null,
        natural_language_trigger: body.naturalLanguageTrigger.trim().slice(0, 1000),
        automation_type: ['briefing', 'digest', 'report', 'reminder', 'planner', 'workflow'].includes(body.automationType ?? '')
          ? body.automationType
          : 'workflow',
        trigger_type: ['schedule', 'interval', 'deadline', 'manual'].includes(body.triggerType ?? '')
          ? body.triggerType
          : 'schedule',
        frequency: ['hourly', 'interval', 'daily', 'weekdays', 'weekly', 'monthly', 'deadline_relative', 'custom'].includes(body.frequency ?? '')
          ? body.frequency
          : 'daily',
        execution_time: typeof body.executionTime === 'string' && /^\d{2}:\d{2}$/.test(body.executionTime)
          ? body.executionTime
          : '08:00',
        cron_expression: body.cronExpression ?? null,
        timezone: safeTimezone(body.timezone),
        providers: Array.isArray(body.providers) ? body.providers.slice(0, 12) : [],
        action_plan: Array.isArray(body.actionPlan) ? body.actionPlan.slice(0, 15) : [],
        approval_policy: body.approvalPolicy === 'remembered_low_risk' ? 'remembered_low_risk' : 'always_ask',
        output_destination: ['in_app_briefing', 'chat_summary', 'draft_doc', 'notification'].includes(body.outputDestination ?? '')
          ? body.outputDestination
          : 'in_app_briefing',
        notification_preference: ['always', 'on_approval_or_failure', 'silent'].includes(body.notificationPreference ?? '')
          ? body.notificationPreference
          : 'always',
        retry_policy: body.retryPolicy && Number.isInteger(body.retryPolicy.maxAttempts) && Number.isInteger(body.retryPolicy.backoffSeconds)
          ? {
              maxAttempts: Math.min(Math.max(1, body.retryPolicy.maxAttempts), 5),
              backoffSeconds: Math.min(Math.max(10, body.retryPolicy.backoffSeconds), 3600),
            }
          : { maxAttempts: 3, backoffSeconds: 60 },
      };

      if (body.action === 'create') {
        const { data, error } = await admin
          .from('automations')
          .insert({ ...payload, user_id: user.id, status: 'paused', pause_reason: 'manual' })
          .select('*')
          .single();
        if (error) return errorResponse(req, 'Could not create automation.', 500, 'DB_ERROR');
        return jsonResponse(req, { automation: data }, 201);
      }

      if (!body.automationId) return errorResponse(req, 'automationId required.', 400, 'INVALID_INPUT');
      const { data: existing } = await admin
        .from('automations')
        .select('id, status, end_date')
        .eq('id', body.automationId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (!existing) return errorResponse(req, 'Automation not found.', 404, 'NOT_FOUND');

      const updatePatch: Record<string, unknown> = { ...payload };
      if (existing.status === 'active') {
        const nextRun = computeNextAutomationRunAt(
          {
            trigger_type: payload.trigger_type,
            frequency: payload.frequency,
            execution_time: payload.execution_time,
            cron_expression: payload.cron_expression,
            timezone: payload.timezone,
            end_date: existing.end_date,
          },
          new Date(),
        );
        updatePatch.next_run_at = nextRun ? nextRun.toISOString() : null;
      }

      const { data, error } = await admin
        .from('automations')
        .update(updatePatch)
        .eq('id', body.automationId)
        .eq('user_id', user.id)
        .select('*')
        .single();
      if (error) return errorResponse(req, 'Could not update automation.', 500, 'DB_ERROR');
      return jsonResponse(req, { automation: data });
    }

    if (!body.automationId) return errorResponse(req, 'automationId required.', 400, 'INVALID_INPUT');

    if (body.action === 'duplicate') {
      const { data: src } = await admin
        .from('automations')
        .select('*')
        .eq('id', body.automationId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (!src) return errorResponse(req, 'Automation not found.', 404, 'NOT_FOUND');
      const { data: copy, error } = await admin
        .from('automations')
        .insert({
          user_id: user.id,
          name: `${String(src.name)} (Copy)`.slice(0, 120),
          description: src.description,
          natural_language_trigger: src.natural_language_trigger,
          cron_expression: src.cron_expression,
          timezone: src.timezone,
          providers: src.providers,
          action_plan: src.action_plan,
          approval_policy: src.approval_policy,
          status: 'paused',
          pause_reason: 'manual',
        })
        .select('*')
        .single();
      if (error) return errorResponse(req, 'Could not duplicate automation.', 500, 'DB_ERROR');
      return jsonResponse(req, { automation: copy }, 201);
    }

    if (body.action === 'run_now') {
      const { data: auto } = await admin
        .from('automations')
        .select('id, user_id')
        .eq('id', body.automationId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (!auto) return errorResponse(req, 'Automation not found.', 404, 'NOT_FOUND');

      const idemKey = `manual:${auto.id}:${Date.now()}`;
      const { data: job, error } = await admin
        .from('automation_jobs')
        .insert({
          automation_id: auto.id,
          user_id: user.id,
          scheduled_for: new Date().toISOString(),
          idempotency_key: idemKey,
          status: 'pending',
        })
        .select('id, status, scheduled_for')
        .single();
      if (error) return errorResponse(req, 'Could not queue automation run.', 500, 'DB_ERROR');
      return jsonResponse(req, { job, status: 'queued' }, 202);
    }

    if (body.action === 'list_runs') {
      const { data: runs } = await admin
        .from('automation_runs')
        .select('*')
        .eq('automation_id', body.automationId)
        .eq('user_id', user.id)
        .order('started_at', { ascending: false })
        .limit(25);
      return jsonResponse(req, { runs: runs ?? [] });
    }

    if (body.action === 'delete') {
      await admin.from('automation_jobs').update({ status: 'cancelled' }).eq('automation_id', body.automationId).eq('user_id', user.id).in('status', ['pending', 'leased']);
      await admin.from('automations').delete().eq('id', body.automationId).eq('user_id', user.id);
      return jsonResponse(req, { status: 'deleted' });
    }

    if (body.action !== 'pause' && body.action !== 'resume') {
      return errorResponse(req, 'Unsupported automation action.', 400, 'INVALID_ACTION');
    }

    const nextStatus = body.action === 'resume' ? 'active' : 'paused';
    if (nextStatus === 'active') {
      const { data: auto } = await admin
        .from('automations')
        .select('id, trigger_type, frequency, execution_time, cron_expression, timezone, end_date')
        .eq('id', body.automationId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (!auto) return errorResponse(req, 'Automation not found.', 404, 'NOT_FOUND');
      const nextRun = computeNextAutomationRunAt(auto, new Date());
      const { error: resumeErr } = await admin
        .from('automations')
        .update({ status: 'active', pause_reason: null, next_run_at: nextRun ? nextRun.toISOString() : null })
        .eq('id', body.automationId)
        .eq('user_id', user.id);
      if (resumeErr) return errorResponse(req, 'Could not resume automation.', 500, 'DB_ERROR');
      return jsonResponse(req, {
        status: 'active',
        nextRunAt: nextRun ? nextRun.toISOString() : null,
      });
    }

    const { error: pauseErr } = await admin
      .from('automations')
      .update({ status: nextStatus, next_run_at: null, pause_reason: 'manual' })
      .eq('id', body.automationId)
      .eq('user_id', user.id);
    if (pauseErr) return errorResponse(req, 'Could not pause automation.', 500, 'DB_ERROR');

    return jsonResponse(req, { status: nextStatus });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(req, 'Automation operation failed.', code === 'UNAUTHORIZED' ? 401 : 500, code);
  }
});
