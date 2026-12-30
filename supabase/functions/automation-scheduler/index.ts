import { errorResponse, jsonResponse } from '../_shared/http.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { timingSafeEqualString } from '../_shared/security.ts';

/**
 * Central Phase 7 scheduler endpoint (invoked by Supabase Cron / pg_cron + pg_net).
 * Enqueues idempotent automation_jobs for active due automations instead of creating
 * per-user cron jobs.
 * LOCAL SOURCE ONLY — do not deploy without explicit authorisation.
 */
Deno.serve(async (req) => {
  const cronSecret = Deno.env.get('AUTOMATION_CRON_SECRET');
  const provided = req.headers.get('x-cron-secret') ?? '';
  if (!cronSecret || !provided || !timingSafeEqualString(provided, cronSecret)) {
    return errorResponse(req, 'Unauthorized scheduler invocation.', 401, 'UNAUTHORIZED');
  }

  const admin = getSupabaseAdmin();
  const now = new Date();
  const bucketKey = now.toISOString().slice(0, 16); // minute-level idempotency bucket

  const { data: dueAutos, error } = await admin
    .from('automations')
    .select('id, user_id, next_run_at, cron_expression, timezone')
    .eq('status', 'active')
    .not('next_run_at', 'is', null)
    .lte('next_run_at', now.toISOString())
    .limit(50);

  if (error) {
    return errorResponse(req, 'Failed to query due automations.', 500, 'DB_ERROR');
  }

  const enqueued: string[] = [];
  for (const auto of dueAutos ?? []) {
    const idempotencyKey = `sched:${auto.id}:${bucketKey}`;
    const { error: insErr } = await admin.from('automation_jobs').insert({
      automation_id: auto.id,
      user_id: auto.user_id,
      scheduled_for: now.toISOString(),
      idempotency_key: idempotencyKey,
      status: 'pending',
    });
    if (!insErr) enqueued.push(auto.id as string);
  }

  return jsonResponse(req, {
    checkedAt: now.toISOString(),
    dueCount: dueAutos?.length ?? 0,
    enqueuedCount: enqueued.length,
    enqueuedAutomationIds: enqueued,
  });
});
