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
    const body = await readJsonWithLimit<{ taskId?: string; cancelAll?: boolean }>(req, 8_000);
    const admin = getSupabaseAdmin();

    if (body.cancelAll) {
      await admin
        .from('tasks')
        .update({ status: 'cancelled', completed_at: new Date().toISOString(), summary: 'Emergency stop activated.' })
        .eq('user_id', user.id)
        .in('status', ['queued', 'understanding', 'planning', 'running', 'waiting_for_approval', 'waiting_for_permission', 'waiting_for_device']);

      await admin
        .from('approvals')
        .update({ status: 'cancelled', decided_at: new Date().toISOString() })
        .eq('user_id', user.id)
        .eq('status', 'pending');

      await admin
        .from('device_actions')
        .update({ status: 'cancelled' })
        .eq('user_id', user.id)
        .in('status', ['waiting_for_device', 'waiting_for_approval']);

      await admin.from('audit_logs').insert({
        user_id: user.id,
        event_type: 'emergency_stop',
        summary: 'User activated emergency stop to cancel active tasks and pending approvals.',
      });
      return jsonResponse(req, { status: 'cancelled_all' });
    }

    if (!body.taskId) return errorResponse(req, 'taskId or cancelAll is required.', 400, 'INVALID_INPUT');

    await admin
      .from('tasks')
      .update({ status: 'cancelled', completed_at: new Date().toISOString(), summary: 'Cancelled by user.' })
      .eq('id', body.taskId)
      .eq('user_id', user.id);

    await admin
      .from('approvals')
      .update({ status: 'cancelled', decided_at: new Date().toISOString() })
      .eq('task_id', body.taskId)
      .eq('user_id', user.id)
      .eq('status', 'pending');

    await admin
      .from('device_actions')
      .update({ status: 'cancelled' })
      .eq('task_id', body.taskId)
      .eq('user_id', user.id)
      .in('status', ['waiting_for_device', 'waiting_for_approval']);

    return jsonResponse(req, { status: 'cancelled', taskId: body.taskId });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(req, 'Failed to cancel task.', code === 'UNAUTHORIZED' ? 401 : 500, code);
  }
});
