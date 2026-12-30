import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireActiveAuth } from '../_shared/auth.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { runAgentTask } from '../_shared/ai/orchestrator.ts';

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');

  try {
    const user = await requireActiveAuth(req);
    const body = await readJsonWithLimit<{ taskId?: string }>(req, 16_000);
    if (!body.taskId) return errorResponse(req, 'taskId is required.', 400, 'INVALID_INPUT');

    const admin = getSupabaseAdmin();
    const { data: task } = await admin
      .from('tasks')
      .select('id, conversation_id, command, status')
      .eq('id', body.taskId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!task) return errorResponse(req, 'Task not found.', 404, 'NOT_FOUND');
    if (!task.conversation_id) return errorResponse(req, 'Task has no conversation.', 400, 'INVALID_TASK');

    // Only queued or failed tasks may be executed/retried here (never cancelled, running, completed, or awaiting approval)
    if (task.status !== 'queued' && task.status !== 'failed') {
      return errorResponse(
        req,
        `Task cannot be executed from state "${String(task.status)}".`,
        409,
        'INVALID_TASK_STATE',
      );
    }

    const result = await runAgentTask({
      userId: user.id,
      taskId: task.id as string,
      conversationId: task.conversation_id as string,
      command: task.command as string,
    });
    return jsonResponse(req, { taskId: task.id, ...result });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    const status = code === 'UNAUTHORIZED' ? 401 : code === 'ACCOUNT_SUSPENDED' ? 403 : 500;
    return errorResponse(
      req,
      code === 'ACCOUNT_SUSPENDED' ? 'Account is suspended.' : 'Task execution failed.',
      status,
      code,
    );
  }
});
