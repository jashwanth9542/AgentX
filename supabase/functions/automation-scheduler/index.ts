import { errorResponse, jsonResponse } from '../_shared/http.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { timingSafeEqualString } from '../_shared/security.ts';
import {
  buildScheduledJobIdempotencyKey,
  computeNextAutomationRunAt,
} from '../_shared/scheduling.ts';

/**
 * Central Phase 7 scheduler endpoint (invoked by Supabase Cron / pg_cron + pg_net).
 *
 * Crash-safe atomic scheduling via `public.enqueue_due_automation_job`:
 * 1. Inserts `automation_jobs` AND advances `automations.next_run_at` inside ONE
 *    PostgreSQL transaction (`FOR UPDATE SKIP LOCKED`), so a crash or timeout
 *    cannot advance `next_run_at` without inserting the job (zero silent loss).
 * 2. One-time / ended automations set `next_run_at = null`, `status = 'paused'`,
 *    `pause_reason = 'final_schedule_enqueued'`, and `is_final_occurrence = true`
 *    so the worker executes the legitimate final job while manually paused
 *    automations remain blocked.
 * 3. Idempotency key is bound strictly to the exact due slot (`sched:<id>:<dueSlotIso>`),
 *    preventing overdue automations from flooding duplicate jobs every minute.
 */
Deno.serve(async (req) => {
  const cronSecret = Deno.env.get('AUTOMATION_CRON_SECRET');
  const provided = req.headers.get('x-cron-secret') ?? '';
  if (!cronSecret || !provided || !timingSafeEqualString(provided, cronSecret)) {
    return errorResponse(req, 'Unauthorized scheduler invocation.', 401, 'UNAUTHORIZED');
  }

  const admin = getSupabaseAdmin();
  const now = new Date();
  const nowIso = now.toISOString();

  const { data: dueAutos, error } = await admin
    .from('automations')
    .select('id, user_id, next_run_at, trigger_type, frequency, execution_time, cron_expression, timezone, end_date, status, retry_policy')
    .eq('status', 'active')
    .not('next_run_at', 'is', null)
    .lte('next_run_at', nowIso)
    .limit(50);

  if (error) {
    return errorResponse(req, 'Failed to query due automations.', 500, 'DB_ERROR');
  }

  const enqueued: string[] = [];
  const pausedOneTime: string[] = [];
  const skippedRace: string[] = [];
  const errors: Array<{ automationId: string; code: string }> = [];

  for (const auto of dueAutos ?? []) {
    const dueSlotIso = String(auto.next_run_at);
    const nextRun = computeNextAutomationRunAt(auto, now);
    const nextRunIso = nextRun ? nextRun.toISOString() : null;
    const idempotencyKey = buildScheduledJobIdempotencyKey(String(auto.id), dueSlotIso);
    const maxAttempts =
      auto.retry_policy &&
        typeof auto.retry_policy === 'object' &&
        Number.isInteger((auto.retry_policy as { maxAttempts?: number }).maxAttempts)
        ? Math.min(Math.max(1, Number((auto.retry_policy as { maxAttempts?: number }).maxAttempts)), 5)
        : 3;

    const { data: rpcRows, error: rpcErr } = await admin.rpc('enqueue_due_automation_job', {
      p_automation_id: auto.id,
      p_due_slot: dueSlotIso,
      p_next_run_at: nextRunIso,
      p_idempotency_key: idempotencyKey,
      p_max_attempts: maxAttempts,
    });

    if (rpcErr) {
      const pgCode = String((rpcErr as { code?: string }).code ?? 'RPC_ERROR');
      errors.push({ automationId: String(auto.id), code: pgCode });
      continue;
    }

    const row = Array.isArray(rpcRows) ? rpcRows[0] as { outcome?: string } | undefined : undefined;
    const outcome = row?.outcome ?? 'skipped_race';

    if (outcome === 'enqueued') {
      enqueued.push(String(auto.id));
    } else if (outcome === 'enqueued_final') {
      enqueued.push(String(auto.id));
      pausedOneTime.push(String(auto.id));
    } else if (outcome === 'duplicate' || outcome === 'skipped_race') {
      skippedRace.push(String(auto.id));
    } else {
      errors.push({ automationId: String(auto.id), code: outcome });
    }
  }

  return jsonResponse(req, {
    checkedAt: nowIso,
    dueCount: dueAutos?.length ?? 0,
    enqueuedCount: enqueued.length,
    enqueuedAutomationIds: enqueued,
    pausedOneTimeCount: pausedOneTime.length,
    skippedDuplicateOrRaceCount: skippedRace.length,
    errors,
  });
});
