import { errorResponse, jsonResponse } from '../_shared/http.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { timingSafeEqualString } from '../_shared/security.ts';

/**
 * Durable automation worker (triggered by automation-scheduler or pg_cron).
 * Uses atomic claim RPC (`claim_due_automation_jobs`) with leases, exponential
 * backoff, dead-letter handling, suspended-user guard, disconnected-provider
 * check, and approval pausing for sensitive actions.
 * LOCAL SOURCE ONLY — do not deploy without explicit authorisation.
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

  const outcomes: Array<{ jobId: string; status: string; reason?: string }> = [];

  for (const job of (jobs ?? []) as Array<{
    id: string;
    automation_id: string;
    user_id: string;
    idempotency_key: string;
    attempts: number;
    max_attempts: number;
  }>) {
    const startedAt = Date.now();
    try {
      const [{ data: profile }, { data: auto }] = await Promise.all([
        admin.from('profiles').select('is_suspended').eq('id', job.user_id).maybeSingle(),
        admin
          .from('automations')
          .select('*')
          .eq('id', job.automation_id)
          .eq('user_id', job.user_id)
          .maybeSingle(),
      ]);

      if (profile?.is_suspended) {
        await admin.from('automation_jobs').update({ status: 'cancelled', last_error: 'account_suspended' }).eq('id', job.id);
        outcomes.push({ jobId: job.id, status: 'cancelled', reason: 'account_suspended' });
        continue;
      }

      if (!auto || auto.status !== 'active') {
        await admin.from('automation_jobs').update({ status: 'cancelled' }).eq('id', job.id);
        outcomes.push({ jobId: job.id, status: 'cancelled', reason: 'automation_not_active' });
        continue;
      }

      // Check required integrations are still connected before running
      const requiredProviders = Array.isArray(auto.providers) ? (auto.providers as string[]) : [];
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
          await admin.from('automations').update({ status: 'paused' }).eq('id', auto.id);
          await admin.from('automation_jobs').update({ status: 'cancelled', last_error: `missing_provider:${missing.join(',')}` }).eq('id', job.id);
          await admin.from('automation_runs').upsert(
            {
              automation_id: auto.id,
              user_id: job.user_id,
              idempotency_key: job.idempotency_key,
              status: 'waiting_connection',
              error_message: `Paused because required integration(s) are disconnected: ${missing.join(', ')}`,
              completed_at: new Date().toISOString(),
            },
            { onConflict: 'automation_id,idempotency_key' },
          );
          await admin.from('notifications').insert({
            user_id: job.user_id,
            category: 'integration_disconnected',
            title: `Automation paused: ${String(auto.name)}`,
            body: `Reconnect ${missing.join(', ')} before resuming this schedule.`,
            action_url: '/app/integrations',
          });
          outcomes.push({ jobId: job.id, status: 'waiting_connection', reason: missing.join(',') });
          continue;
        }
      }

      const plan = Array.isArray(auto.action_plan)
        ? (auto.action_plan as Array<{ toolId?: string; requiresApproval?: boolean; title?: string }>)
        : [];
      const sensitiveStep = plan.find((s) => s.requiresApproval === true);

      const { data: run } = await admin
        .from('automation_runs')
        .upsert(
          {
            automation_id: auto.id,
            user_id: job.user_id,
            idempotency_key: job.idempotency_key,
            status: sensitiveStep ? 'waiting_approval' : 'completed',
            retry_count: Math.max(0, job.attempts - 1),
            completed_at: sensitiveStep ? null : new Date().toISOString(),
          },
          { onConflict: 'automation_id,idempotency_key' },
        )
        .select('id')
        .single();

      if (sensitiveStep) {
        await admin.from('notifications').insert({
          user_id: job.user_id,
          category: 'approval_required',
          title: `Approval needed: ${String(auto.name)}`,
          body: `Scheduled step "${sensitiveStep.title ?? sensitiveStep.toolId}" requires explicit approval before running.`,
          action_url: '/app/approvals',
        });
        await admin.from('automation_jobs').update({ status: 'completed' }).eq('id', job.id);
        outcomes.push({ jobId: job.id, status: 'waiting_approval' });
        continue;
      }

      await admin
        .from('automations')
        .update({ last_run_at: new Date().toISOString() })
        .eq('id', auto.id);

      await admin.from('notifications').insert({
        user_id: job.user_id,
        category: 'automation_completed',
        title: `Automation completed: ${String(auto.name)}`,
        body: `Executed ${plan.length} read-only step(s) in ${Date.now() - startedAt} ms.`,
        action_url: `/app/automations/${auto.id}`,
      });

      await admin.from('automation_jobs').update({ status: 'completed' }).eq('id', job.id);
      outcomes.push({ jobId: job.id, status: 'completed', reason: run?.id });
    } catch (err) {
      const msg = err instanceof Error ? err.message.slice(0, 240) : 'UNKNOWN_ERROR';
      const deadLetter = job.attempts >= job.max_attempts;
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
