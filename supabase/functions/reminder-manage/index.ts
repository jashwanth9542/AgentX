import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireAuth } from '../_shared/auth.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');

  try {
    const user = await requireAuth(req);
    const body = await readJsonWithLimit<{
      action?: 'create' | 'complete' | 'snooze' | 'cancel' | 'delete';
      reminderId?: string;
      title?: string;
      remindAt?: string;
      recurrence?: string;
      snoozedUntil?: string;
      timezone?: string;
    }>(req, 8_000);

    const admin = getSupabaseAdmin();

    if (body.action === 'create') {
      if (!body.title || !body.remindAt) {
        return errorResponse(req, 'title and remindAt are required.', 400, 'INVALID_INPUT');
      }
      const due = new Date(body.remindAt);
      if (Number.isNaN(due.getTime()) || due.getTime() < Date.now() - 60_000) {
        return errorResponse(req, 'Reminder time must be a valid future timestamp.', 400, 'PAST_DATE');
      }
      const { data, error } = await admin
        .from('reminders')
        .insert({
          user_id: user.id,
          title: body.title.trim().slice(0, 200),
          remind_at: due.toISOString(),
          recurrence: body.recurrence ?? 'none',
          timezone: body.timezone ?? 'Asia/Kolkata',
          status: 'scheduled',
        })
        .select('*')
        .single();
      if (error) return errorResponse(req, 'Could not create reminder.', 500, 'DB_ERROR');
      return jsonResponse(req, { reminder: data }, 201);
    }

    if (!body.reminderId) return errorResponse(req, 'reminderId required.', 400, 'INVALID_INPUT');

    if (body.action === 'delete') {
      await admin.from('reminders').delete().eq('id', body.reminderId).eq('user_id', user.id);
      return jsonResponse(req, { status: 'deleted' });
    }
    if (body.action === 'snooze' && body.snoozedUntil) {
      const snoozeDate = new Date(body.snoozedUntil);
      if (Number.isNaN(snoozeDate.getTime()) || snoozeDate.getTime() <= Date.now()) {
        return errorResponse(req, 'Snooze time must be a valid future timestamp.', 400, 'PAST_DATE');
      }
      await admin
        .from('reminders')
        .update({
          status: 'snoozed',
          snoozed_until: snoozeDate.toISOString(),
          remind_at: snoozeDate.toISOString(),
        })
        .eq('id', body.reminderId)
        .eq('user_id', user.id);
      return jsonResponse(req, { status: 'snoozed', snoozedUntil: snoozeDate.toISOString() });
    }

    const nextStatus = body.action === 'complete' ? 'completed' : 'cancelled';
    await admin
      .from('reminders')
      .update({ status: nextStatus })
      .eq('id', body.reminderId)
      .eq('user_id', user.id);
    return jsonResponse(req, { status: nextStatus });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(req, 'Reminder operation failed.', code === 'UNAUTHORIZED' ? 401 : 500, code);
  }
});
