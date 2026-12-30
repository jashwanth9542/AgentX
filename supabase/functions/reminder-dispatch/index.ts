import { errorResponse, jsonResponse } from '../_shared/http.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { timingSafeEqualString } from '../_shared/security.ts';

function computeNextReminderDate(currentIso: string, recurrence: string): Date | null {
  const base = new Date(currentIso);
  if (Number.isNaN(base.getTime())) return null;
  if (recurrence === 'daily') {
    return new Date(base.getTime() + 86_400_000);
  }
  if (recurrence === 'alternate_days') {
    return new Date(base.getTime() + 2 * 86_400_000);
  }
  if (recurrence === 'weekdays') {
    const next = new Date(base.getTime());
    do {
      next.setUTCDate(next.getUTCDate() + 1);
    } while (next.getUTCDay() === 0 || next.getUTCDay() === 6);
    return next;
  }
  if (recurrence === 'weekly') {
    return new Date(base.getTime() + 7 * 86_400_000);
  }
  if (recurrence === 'monthly') {
    const next = new Date(base.getTime());
    next.setUTCMonth(next.getUTCMonth() + 1);
    return next;
  }
  return null;
}

/**
 * Scheduled Phase 11 reminder dispatcher (invoked by cron with AUTOMATION_CRON_SECRET).
 * Deduplicates notifications by reminder ID + timestamp bucket safely (works with
 * both partial and non-partial unique indexes on notifications.dedupe_key).
 * LOCAL SOURCE ONLY — do not deploy without explicit authorisation.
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
  for (const r of dueReminders ?? []) {
    const dedupeKey = `reminder:${r.id}:${String(r.remind_at).slice(0, 16)}`;
    // Safe dedupe check avoids partial-index ON CONFLICT 42P10 error on Postgres
    const { data: existingNotif } = await admin
      .from('notifications')
      .select('id')
      .eq('user_id', r.user_id)
      .eq('dedupe_key', dedupeKey)
      .maybeSingle();

    if (!existingNotif) {
      await admin.from('notifications').insert({
        user_id: r.user_id,
        category: 'upcoming_deadline',
        title: `Reminder: ${String(r.title)}`,
        body: `Scheduled for ${new Date(String(r.remind_at)).toLocaleString()}`,
        action_url: '/app/notifications',
        dedupe_key: dedupeKey,
      });
    }

    const nextDate = computeNextReminderDate(String(r.remind_at), String(r.recurrence ?? 'none'));
    if (nextDate) {
      await admin
        .from('reminders')
        .update({ remind_at: nextDate.toISOString(), status: 'scheduled', snoozed_until: null })
        .eq('id', r.id);
    } else {
      await admin.from('reminders').update({ status: 'completed', snoozed_until: null }).eq('id', r.id);
    }
    dispatched++;
  }

  return jsonResponse(req, { checkedAt: nowIso, dispatched });
});
