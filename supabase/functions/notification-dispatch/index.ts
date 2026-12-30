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
      notificationId?: string;
      markAll?: boolean;
      action?: 'mark_read' | 'mark_all' | 'archive' | 'delete';
    }>(req, 4_000);
    const admin = getSupabaseAdmin();

    if (body.markAll || body.action === 'mark_all') {
      await admin
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('user_id', user.id)
        .is('read_at', null);
      return jsonResponse(req, { status: 'marked_all_read' });
    }

    if (!body.notificationId) {
      return errorResponse(req, 'notificationId or markAll is required.', 400, 'INVALID_INPUT');
    }

    if (body.action === 'delete') {
      await admin.from('notifications').delete().eq('id', body.notificationId).eq('user_id', user.id);
      return jsonResponse(req, { status: 'deleted' });
    }
    if (body.action === 'archive') {
      await admin
        .from('notifications')
        .update({ archived_at: new Date().toISOString() })
        .eq('id', body.notificationId)
        .eq('user_id', user.id);
      return jsonResponse(req, { status: 'archived' });
    }

    await admin
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', body.notificationId)
      .eq('user_id', user.id);

    return jsonResponse(req, { status: 'marked_read' });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(req, 'Notification operation failed.', code === 'UNAUTHORIZED' ? 401 : 500, code);
  }
});
