import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireAuth } from '../_shared/auth.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { logDiagnostic, resolveCorrelationId } from '../_shared/diagnostics.ts';
import { createSupabaseCancellationDb, runCancellation } from '../_shared/cancellation.ts';

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');

  const correlationId = resolveCorrelationId(req);
  const startedAt = Date.now();

  try {
    const user = await requireAuth(req);
    const body = await readJsonWithLimit<{ taskId?: string; cancelAll?: boolean }>(req, 8_000);
    const admin = getSupabaseAdmin();
    const cancelDb = createSupabaseCancellationDb(admin);

    if (body.cancelAll) {
      const outcome = await runCancellation(cancelDb, { userId: user.id, cancelAll: true });
      logDiagnostic({
        correlationId,
        provider: 'agentx',
        stage: outcome.ok ? 'emergency_stop' : 'emergency_stop_partial_failure',
        httpStatus: outcome.httpStatus,
        errorCategory: outcome.ok ? undefined : 'unknown',
        durationMs: Date.now() - startedAt,
        ok: outcome.ok,
      });

      if (!outcome.ok) {
        return errorResponse(
          req,
          'Emergency stop partially failed. One or more cancellation operations could not be persisted; verify active tasks and approvals.',
          500,
          'PARTIAL_SUCCESS',
          {
            correlationId,
            counts: outcome.counts,
            inFlightOperations: outcome.inFlightOperations,
            failedOperations: outcome.failedOperations,
            alreadyCompletedPreserved: true,
          },
        );
      }

      return jsonResponse(req, { ...outcome, correlationId }, 200);
    }

    if (!body.taskId || typeof body.taskId !== 'string' || !body.taskId.trim()) {
      return errorResponse(req, 'taskId or cancelAll is required.', 400, 'INVALID_INPUT', { correlationId });
    }

    const taskId = body.taskId.trim();
    const { data: existingTask, error: lookupErr } = await admin
      .from('tasks')
      .select('id, status')
      .eq('id', taskId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (lookupErr) {
      return errorResponse(req, 'Could not verify task ownership.', 500, 'DB_ERROR', { correlationId });
    }
    if (!existingTask) {
      return errorResponse(req, 'Task not found.', 404, 'NOT_FOUND', { correlationId });
    }

    const outcome = await runCancellation(cancelDb, { userId: user.id, taskId });
    logDiagnostic({
      correlationId,
      provider: 'agentx',
      stage: outcome.ok ? 'task_cancel' : 'task_cancel_partial_failure',
      httpStatus: outcome.httpStatus,
      durationMs: Date.now() - startedAt,
      ok: outcome.ok,
    });

    if (!outcome.ok) {
      return errorResponse(
        req,
        'Task cancellation partially failed. Inspect failedOperations before assuming all steps stopped.',
        500,
        'PARTIAL_SUCCESS',
        {
          correlationId,
          taskId,
          counts: outcome.counts,
          inFlightOperations: outcome.inFlightOperations,
          failedOperations: outcome.failedOperations,
          alreadyCompletedPreserved: true,
        },
      );
    }

    return jsonResponse(req, { ...outcome, taskId, previousStatus: existingTask.status, correlationId }, 200);
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    const status = code === 'UNAUTHORIZED' ? 401 : 500;
    logDiagnostic({
      correlationId,
      provider: 'agentx',
      stage: 'agent_cancel_error',
      httpStatus: status,
      errorCategory: code === 'UNAUTHORIZED' ? 'auth_expired' : 'unknown',
      durationMs: Date.now() - startedAt,
      ok: false,
    });
    return errorResponse(req, 'Failed to cancel task.', status, code, { correlationId });
  }
});
