import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireActiveAuth } from '../_shared/auth.ts';
import { checkRateLimit } from '../_shared/rateLimit.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { runAgentTask } from '../_shared/ai/orchestrator.ts';
import { logDiagnostic, resolveCorrelationId } from '../_shared/diagnostics.ts';
import { understandIntent } from '../_shared/intelligence/intentEngine.ts';

interface CommandBody {
  command?: string;
  conversationId?: string;
  selectedProviders?: string[];
  idempotencyKey?: string;
  inputSource?: 'text' | 'voice';
}

function sanitiseDbError(
  operation: string,
  err: { code?: string; message?: string; hint?: string } | null,
) {
  const pgCode = err?.code ?? 'UNKNOWN';
  const safeMessage = (err?.message ?? 'Database operation failed.')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, '[REDACTED]')
    .slice(0, 220);

  if (pgCode === '42501') {
    return {
      status: 500,
      code: 'DB_PERMISSION_DENIED',
      message: `Database permission denied during ${operation} (PostgreSQL 42501). Ensure service_role grants are applied.`,
      details: { operation, pgCode },
    };
  }
  if (pgCode === '23503') {
    return {
      status: 400,
      code: 'MISSING_PROFILE_OR_FK',
      message: `Required account record missing during ${operation} (PostgreSQL 23503).`,
      details: { operation, pgCode },
    };
  }
  if (pgCode === '42P01' || pgCode === '42703') {
    return {
      status: 500,
      code: 'DB_SCHEMA_MISMATCH',
      message: `Database schema mismatch during ${operation} (PostgreSQL ${pgCode}).`,
      details: { operation, pgCode },
    };
  }
  return {
    status: 500,
    code: 'DB_ERROR',
    message: `Could not complete ${operation}: ${safeMessage}`,
    details: { operation, pgCode },
  };
}

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');

  const correlationId = resolveCorrelationId(req);
  const reqStartedAt = Date.now();
  let activeTaskId: string | null = null;
  let activeUserId: string | null = null;

  try {
    const user = await requireActiveAuth(req);
    activeUserId = user.id;
    const allowed = await checkRateLimit('agent-command', user.id, 20, 60);
    if (!allowed) return errorResponse(req, 'Rate limit exceeded. Please wait a minute.', 429, 'RATE_LIMITED');

    const body = await readJsonWithLimit<CommandBody>(req, 64_000);
    const command = (body.command ?? '').trim();
    if (!command || command.length > 8000) {
      return errorResponse(req, 'Command must be between 1 and 8000 characters.', 400, 'INVALID_COMMAND');
    }

    const admin = getSupabaseAdmin();

    // Ensure profile bootstrap record exists safely before referencing user data
    await admin
      .from('profiles')
      .upsert({ id: user.id }, { onConflict: 'id', ignoreDuplicates: true });

    let conversationId = body.conversationId ?? '';

    if (conversationId) {
      const { data: existingConv, error: fetchErr } = await admin
        .from('conversations')
        .select('id')
        .eq('id', conversationId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (fetchErr) {
        const mapped = sanitiseDbError('conversation lookup', fetchErr);
        return errorResponse(req, mapped.message, mapped.status, mapped.code, mapped.details);
      }
      if (!existingConv) return errorResponse(req, 'Conversation not found.', 404, 'NOT_FOUND');
    } else {
      const { data: newConv, error: convErr } = await admin
        .from('conversations')
        .insert({ user_id: user.id, title: command.slice(0, 64) })
        .select('id')
        .single();
      if (convErr || !newConv) {
        const mapped = sanitiseDbError('conversation creation', convErr);
        return errorResponse(req, mapped.message, mapped.status, mapped.code, mapped.details);
      }
      conversationId = newConv.id as string;
    }

    // Idempotency check prevents duplicate tasks/messages for completed OR in-flight retries
    if (body.idempotencyKey) {
      const { data: existingTask } = await admin
        .from('tasks')
        .select('id, status, summary')
        .eq('user_id', user.id)
        .eq('idempotency_key', body.idempotencyKey)
        .maybeSingle();
      if (
        existingTask &&
        ['queued', 'understanding', 'planning', 'running', 'waiting_for_approval', 'completed'].includes(
          String(existingTask.status),
        )
      ) {
        return jsonResponse(req, {
          taskId: existingTask.id,
          conversationId,
          status: existingTask.status,
          summary: existingTask.summary,
          deduplicated: true,
        });
      }
    }

    const { data: task, error: taskErr } = await admin
      .from('tasks')
      .insert({
        user_id: user.id,
        conversation_id: conversationId,
        command,
        status: 'queued',
        idempotency_key: body.idempotencyKey ?? null,
      })
      .select('id')
      .single();

    if (taskErr || !task) {
      const mapped = sanitiseDbError('task creation', taskErr);
      return errorResponse(req, mapped.message, mapped.status, mapped.code, mapped.details);
    }
    const taskId = task.id as string;
    activeTaskId = taskId;

    const inputSource = body.inputSource === 'voice' ? 'voice' : 'text';
    const { error: msgErr } = await admin.from('messages').insert({
      conversation_id: conversationId,
      user_id: user.id,
      role: 'user',
      content: command,
      task_id: taskId,
      metadata: { inputSource },
    });
    if (msgErr) {
      const mapped = sanitiseDbError('message insert', msgErr);
      return errorResponse(req, mapped.message, mapped.status, mapped.code, mapped.details);
    }

    await admin.from('usage_records').insert({
      user_id: user.id,
      metric: 'agent_command',
      quantity: 1,
    });

    if (!Deno.env.get('GEMINI_API_KEY')) {
      const setupMsg =
        'Gemini API key secret (`GEMINI_API_KEY`) is missing on the server. Note: check Supabase Edge Function Secrets to ensure the name is exactly `GEMINI_API_KEY` (with no spaces or prefix).';
      await admin
        .from('tasks')
        .update({ status: 'waiting_for_credentials', summary: setupMsg, error_message: 'GEMINI_API_KEY_NOT_CONFIGURED' })
        .eq('id', taskId);
      await admin.from('messages').insert({
        conversation_id: conversationId,
        user_id: user.id,
        role: 'assistant',
        content: setupMsg,
        task_id: taskId,
      });
      return jsonResponse(req, { taskId, conversationId, status: 'waiting_for_credentials', summary: setupMsg }, 200);
    }

    // Structured intent understanding (fixes greeting prefixes like "Hi Mama, open YouTube")
    const { data: prefs } = await admin
      .from('user_preferences')
      .select('assistant_name, wake_word_aliases')
      .eq('user_id', user.id)
      .maybeSingle();
    const intent = understandIntent(command, {
      correlationId,
      assistantNames: prefs?.assistant_name ? [String(prefs.assistant_name)] : [],
      aliases: Array.isArray(prefs?.wake_word_aliases) ? prefs.wake_word_aliases.map(String) : [],
      hasConversationContext: Boolean(body.conversationId),
    });

    const result = await runAgentTask({
      userId: user.id,
      taskId,
      conversationId,
      command: intent.normalizedCommand || command,
      selectedProviders: body.selectedProviders,
      correlationId,
    });

    return jsonResponse(req, { taskId, conversationId, intent, ...result, correlationId }, 200);
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    const mapped: Record<string, { status: number; message: string; category: string }> = {
      UNAUTHORIZED: { status: 401, message: 'Authentication expired or missing. Please sign in again.', category: 'auth_expired' },
      ACCOUNT_SUSPENDED: { status: 403, message: 'Your account is suspended. Contact support for assistance.', category: 'auth_expired' },
      SERVER_SUPABASE_NOT_CONFIGURED: { status: 500, message: 'Server Supabase configuration is incomplete.', category: 'missing_credentials' },
      PAYLOAD_TOO_LARGE: { status: 413, message: 'Request payload too large.', category: 'bad_request' },
      GEMINI_API_KEY_NOT_CONFIGURED: {
        status: 503,
        message: 'GEMINI_API_KEY is not configured in Supabase Edge Function secrets.',
        category: 'missing_credentials',
      },
      GEMINI_AUTH_ERROR: {
        status: 502,
        message: 'Gemini API rejected the server API key. Verify GEMINI_API_KEY in Supabase secrets.',
        category: 'auth_expired',
      },
      GEMINI_MODEL_UNAVAILABLE: {
        status: 502,
        message: 'Configured Gemini model is unavailable. Set GEMINI_MODEL to gemini-3.5-flash-lite.',
        category: 'model_unavailable',
      },
      GEMINI_BAD_REQUEST: {
        status: 502,
        message: 'Gemini rejected the request format. Please rephrase and retry.',
        category: 'bad_request',
      },
      GEMINI_QUOTA_EXCEEDED: {
        status: 429,
        message: 'Gemini free-tier quota exceeded. Please wait briefly and try again.',
        category: 'quota_exceeded',
      },
      GEMINI_TIMEOUT: {
        status: 504,
        message: 'Gemini request timed out. Please retry.',
        category: 'timeout',
      },
      GEMINI_NETWORK_ERROR: {
        status: 502,
        message: 'Network error contacting Gemini service. Please retry shortly.',
        category: 'network_error',
      },
      GEMINI_EMPTY_RESPONSE: {
        status: 502,
        message: 'Gemini returned an empty response. Please try again.',
        category: 'empty_response',
      },
      GEMINI_CONTENT_BLOCKED: {
        status: 422,
        message: 'The response was blocked by Gemini safety policies.',
        category: 'content_blocked',
      },
      GEMINI_SERVER_ERROR: {
        status: 502,
        message: 'Gemini service is temporarily unavailable. Please retry shortly.',
        category: 'transient_server',
      },
      FAILED_TO_CREATE_APPROVAL: {
        status: 500,
        message: 'Could not persist the pending approval request. No external action was executed.',
        category: 'unknown',
      },
    };
    const lookupKey = code.startsWith('FAILED_TO_CREATE_APPROVAL') ? 'FAILED_TO_CREATE_APPROVAL' : code;
    const info = mapped[lookupKey] ?? {
      status: 500,
      message: `Failed to process agent command (${code}).`,
      category: 'unknown',
    };

    logDiagnostic({
      correlationId,
      provider: code.startsWith('GEMINI_') ? 'gemini' : 'agentx',
      stage: 'agent_command_error',
      httpStatus: info.status,
      errorCategory: info.category as Parameters<typeof logDiagnostic>[0]['errorCategory'],
      durationMs: Date.now() - reqStartedAt,
      ok: false,
    });

    if (activeTaskId && activeUserId) {
      try {
        const admin = getSupabaseAdmin();
        await admin
          .from('tasks')
          .update({
            status: 'failed',
            error_message: code.slice(0, 180),
            summary: info.message,
            completed_at: new Date().toISOString(),
          })
          .eq('id', activeTaskId)
          .eq('user_id', activeUserId);
      } catch {
        // Best-effort task failure state recording
      }
    }

    return errorResponse(req, info.message, info.status, code, {
      correlationId,
      errorCategory: info.category,
    });
  }
});
