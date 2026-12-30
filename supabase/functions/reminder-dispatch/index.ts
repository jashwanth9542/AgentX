import { errorResponse, jsonResponse } from '../_shared/http.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { timingSafeEqualString } from '../_shared/security.ts';
import { computeNextReminderDate } from '../_shared/scheduling.ts';

/**
 * Scheduled Phase 11 reminder dispatcher (invoked by cron with AUTOMATION_CRON_SECRET).
 *
 * Crash-safe atomic dispatch via `public.dispatch_due_reminder`:
 * 1. Inserts deduplicated notification (`reminder:<id>:<ISO>`) AND advances
 *    `reminders.remind_at` (or marks one-time `completed`) inside ONE PostgreSQL
 *    transaction (`FOR UPDATE SKIP LOCKED`), so a crash/timeout can NEVER
 *    silently lose a reminder after advancing it.
 * 2. Concurrent invocations skip locked/advanced rows and suppress duplicates
 *    via `ON CONFLICT (user_id, dedupe_key) DO NOTHING`.
 * 3. Respects user timezone for weekday/monthly recurrences.
 */
Deno.serve(async (req) => {
  const cronSecret = Deno.env.get('AUTOMATION_CRON_SECRET');
  const provided = req.headers.get('x-cron-secret') ?? '';
  if (!cronSecret || !provided || !timingSafeEqualString(provided, cronSecret)) {
    return errorResponse(req, 'Unauthorized dispatcher invocation.', 401, 'UNAUTHORIZED');
  }

  const admin = getSupabaseAdmin();
  const nowIso = new Date().toISOString();

  const { data: dueReminders, error } = await admin
    .from('reminders')
    .select('*')
    .in('status', ['scheduled', 'snoozed'])
    .lte('remind_at', nowIso)
    .limit(50);

  if (error) return errorResponse(req, 'Failed to load due reminders.', 500, 'DB_ERROR');

  let dispatched = 0;
  let skippedRace = 0;
  const errors: Array<{ reminderId: string; code: string }> = [];

  for (const r of dueReminders ?? []) {
    const dueAtIso = String(r.remind_at);
    const nextDate = computeNextReminderDate(
      dueAtIso,
      String(r.recurrence ?? 'none'),
      r.timezone ? String(r.timezone) : 'Asia/Kolkata',
    );
    const normalizedSlot = new Date(dueAtIso).toISOString();
    const dedupeKey = `reminder:${r.id}:${normalizedSlot}`;

    const { data: rpcRows, error: rpcErr } = await admin.rpc('dispatch_due_reminder', {
      p_reminder_id: r.id,
      p_due_at: dueAtIso,
      p_next_remind_at: nextDate ? nextDate.toISOString() : null,
      p_dedupe_key: dedupeKey,
      p_title: `Reminder: ${String(r.title)}`,
      p_body: `Scheduled for ${normalizedSlot}`,
      p_action_url: '/app/notifications',
    });

    if (rpcErr) {
      errors.push({
        reminderId: String(r.id),
        code: String((rpcErr as { code?: string }).code ?? 'RPC_ERROR'),
      });
      continue;
    }

    const row = Array.isArray(rpcRows) ? rpcRows[0] as { outcome?: string } | undefined : undefined;
    const outcome = row?.outcome ?? 'skipped_race';

    if (outcome === 'dispatched') {
      dispatched++;
    } else if (outcome === 'duplicate' || outcome === 'skipped_race') {
      skippedRace++;
    } else {
      errors.push({ reminderId: String(r.id), code: outcome });
    }
  }

  return jsonResponse(req, { checkedAt: nowIso, dispatched, skippedRace, errors });
});
