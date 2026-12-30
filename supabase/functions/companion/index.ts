import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireActiveAuth } from '../_shared/auth.ts';
import { checkRateLimit } from '../_shared/rateLimit.ts';
import { getSupabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { logDiagnostic, resolveCorrelationId } from '../_shared/diagnostics.ts';
import { sha256Hex } from '../_shared/crypto.ts';
import { callGeminiWithTools } from '../_shared/ai/gemini.ts';
import { AgentXError, formatErrorDetails } from '../_shared/intelligence/errors.ts';
import { understandIntent } from '../_shared/intelligence/intentEngine.ts';
import { performVerifiedWebResearch } from '../_shared/intelligence/webResearch.ts';
import {
  detectDuplicateOrConflict,
  normalizeMemoryInput,
  selectRelevantMemories,
  type MemoryRecord,
} from '../_shared/intelligence/memoryEngine.ts';
import {
  assertDeviceCanExecute,
  validateActionAcknowledgement,
  validateDeviceAction,
  validateDeviceRegistration,
  type DeviceRecord,
} from '../_shared/intelligence/deviceCompanion.ts';
import {
  analyzeScamIndicators,
  buildSafeContextPrompt,
  validateContextAssistRequest,
} from '../_shared/intelligence/contextAssist.ts';
import {
  analyzeImageWithGemini,
  type MultimodalOperation,
} from '../_shared/intelligence/multimodal.ts';
import {
  DEFAULT_ROUTINE_TEMPLATES,
  slugifyRoutineName,
  validateRoutineSteps,
} from '../_shared/intelligence/routinesEngine.ts';
import { validatePreferencePatch } from '../_shared/intelligence/preferencesEngine.ts';
import {
  assertExpectedRevision,
  deduplicateById,
  EXCLUDED_SYNC_DATA,
  validateSyncRequest,
} from '../_shared/intelligence/syncEngine.ts';
import { createExecutionPlan, executePlan, type ExecutionPlan } from '../_shared/intelligence/planningEngine.ts';
import { createApprovalRecord } from '../_shared/permissions/engine.ts';
import { getToolDefinition } from '../_shared/tools/registry.ts';
import { createSupabaseCancellationDb, runCancellation } from '../_shared/cancellation.ts';

/**
 * AgentX Unified Multi-Device Companion Edge Function (`POST /functions/v1/companion`).
 *
 * Consolidates Phase 1–9 companion APIs behind one JWT-authenticated,
 * rate-limited, correlation-tracked endpoint with zero duplicate auth/CORS logic.
 * Existing Edge Functions (`agent-command`, `agent-resume`, `approval-decision`, etc.)
 * remain untouched in contract and fully compatible.
 */
Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');

  const correlationId = resolveCorrelationId(req);
  const startedAt = Date.now();
  let op = 'unknown';

  try {
    const user = await requireActiveAuth(req);
    const allowed = await checkRateLimit('companion', user.id, 60, 60);
    if (!allowed) {
      throw new AgentXError('RATE_LIMITED', 'Companion rate limit exceeded. Please wait briefly.');
    }

    const body = await readJsonWithLimit<Record<string, unknown>>(req, 64_000);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new AgentXError('INVALID_INPUT', 'JSON object request body is required.');
    }
    op = String(body.op ?? '').trim().toLowerCase();
    const admin = getSupabaseAdmin();

    // ---------------- PHASE 1: INTENT UNDERSTANDING ----------------
    if (op === 'intent') {
      const command = String(body.command ?? '').trim();
      if (!command || command.length > 8000) {
        throw new AgentXError('INVALID_INPUT', 'command must be 1..8000 characters.');
      }

      const [{ data: prefs }, { data: routines }] = await Promise.all([
        admin
          .from('user_preferences')
          .select('assistant_name, wake_word_aliases')
          .eq('user_id', user.id)
          .maybeSingle(),
        admin
          .from('personal_routines')
          .select('trigger_phrase')
          .eq('user_id', user.id)
          .eq('enabled', true),
      ]);

      const assistantNames = prefs?.assistant_name ? [String(prefs.assistant_name)] : [];
      const aliases = Array.isArray(prefs?.wake_word_aliases) ? prefs.wake_word_aliases.map(String) : [];
      const customRoutines = (routines ?? []).map((r) => String(r.trigger_phrase ?? ''));

      const result = understandIntent(command, {
        correlationId,
        assistantNames,
        aliases,
        customRoutines,
        hasConversationContext: Boolean(body.conversationId),
      });

      logDiagnostic({
        correlationId,
        provider: 'agentx',
        stage: 'companion_intent',
        httpStatus: 200,
        durationMs: Date.now() - startedAt,
        ok: true,
      });
      return jsonResponse(req, result, 200);
    }

    // ---------------- PHASE 2: VERIFIED WEB RESEARCH ----------------
    if (op === 'research') {
      const query = String(body.query ?? '').trim();
      if (!query || query.length > 200) {
        throw new AgentXError('INVALID_INPUT', 'query must be 1..200 characters.');
      }

      const queryHash = await sha256Hex(query.toLowerCase());
      const { data: cachedRow } = await admin
        .from('research_cache')
        .select('payload, expires_at')
        .eq('query_hash', queryHash)
        .maybeSingle();

      if (cachedRow && new Date(String(cachedRow.expires_at)).getTime() > Date.now() && !body.bypassCache) {
        return jsonResponse(req, { ...(cachedRow.payload as Record<string, unknown>), cached: true, correlationId }, 200);
      }

      const research = await performVerifiedWebResearch(query, {
        maxResults: typeof body.maxResults === 'number' ? body.maxResults : 8,
        bypassCache: Boolean(body.bypassCache),
      });

      if (research.researchStatus === 'verified' && research.results.length > 0) {
        await admin.from('research_cache').upsert({
          query_hash: queryHash,
          normalized_query: query.toLowerCase(),
          provider_used: research.providerUsed,
          research_status: research.researchStatus,
          payload: research,
          expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
        });
      }

      logDiagnostic({
        correlationId,
        provider: research.providerUsed,
        stage: 'companion_research',
        httpStatus: 200,
        durationMs: Date.now() - startedAt,
        ok: research.researchStatus !== 'provider_unavailable',
      });
      return jsonResponse(req, { ...research, correlationId }, 200);
    }

    // ---------------- PHASE 3: PERSONAL MEMORY ----------------
    if (op === 'memory') {
      const action = String(body.action ?? 'list').toLowerCase();

      if (action === 'list' || action === 'search') {
        const { data, error } = await admin
          .from('memories')
          .select('id, category, key, value, source, confirmed, expires_at, created_at, updated_at')
          .eq('user_id', user.id)
          .order('updated_at', { ascending: false })
          .limit(100);
        if (error) throw new AgentXError('PROVIDER_UNAVAILABLE', 'Could not load memories.');
        const rows = (data ?? []) as MemoryRecord[];
        const active = rows.filter((m) => !m.expires_at || Date.parse(m.expires_at) > Date.now());
        if (action === 'search' && typeof body.query === 'string' && body.query.trim()) {
          const picked = selectRelevantMemories(active, body.query, { maxItems: 12, maxChars: 4000 });
          return jsonResponse(req, { memories: picked.selected, correlationId }, 200);
        }
        return jsonResponse(req, { memories: active, correlationId }, 200);
      }

      if (action === 'create') {
        const norm = normalizeMemoryInput({
          category: body.category,
          key: body.key,
          value: body.value,
          expiresAt: body.expiresAt,
        });
        if (!norm.ok) {
          throw new AgentXError(norm.code === 'PERMISSION_DENIED' ? 'PERMISSION_DENIED' : 'INVALID_INPUT', norm.reason);
        }
        const { data: existing } = await admin
          .from('memories')
          .select('id, category, key, value')
          .eq('user_id', user.id)
          .eq('category', norm.category);
        const dup = detectDuplicateOrConflict((existing ?? []) as MemoryRecord[], norm);

        if (dup.status === 'duplicate' && dup.matched?.id) {
          return jsonResponse(req, { status: 'duplicate', memory: dup.matched, deduplicated: true, correlationId }, 200);
        }
        if (dup.status === 'conflict' && dup.matched?.id && body.overwrite !== true) {
          throw new AgentXError(
            'REVISION_CONFLICT',
            `Memory "${norm.key}" already exists with a different value. Pass overwrite: true to update.`,
            { details: { existingId: dup.matched.id } },
          );
        }
        if (dup.status === 'conflict' && dup.matched?.id && body.overwrite === true) {
          const { data: updated, error: updErr } = await admin
            .from('memories')
            .update({ value: norm.value, expires_at: norm.expiresAt, source: 'user_manual', confirmed: true })
            .eq('id', dup.matched.id)
            .eq('user_id', user.id)
            .select('id, category, key, value, source, expires_at, updated_at')
            .single();
          if (updErr || !updated) throw new AgentXError('PROVIDER_UNAVAILABLE', 'Failed to update memory.');
          return jsonResponse(req, { status: 'updated', memory: updated, correlationId }, 200);
        }

        const { data: created, error: insErr } = await admin
          .from('memories')
          .insert({
            user_id: user.id,
            category: norm.category,
            key: norm.key,
            value: norm.value,
            source: 'user_manual',
            confirmed: true,
            expires_at: norm.expiresAt,
          })
          .select('id, category, key, value, source, expires_at, created_at, updated_at')
          .single();
        if (insErr || !created) throw new AgentXError('PROVIDER_UNAVAILABLE', 'Failed to save memory.');
        return jsonResponse(req, { status: 'created', memory: created, correlationId }, 201);
      }

      if (action === 'update') {
        const memoryId = String(body.memoryId ?? '').trim();
        if (!memoryId) throw new AgentXError('INVALID_INPUT', 'memoryId is required.');
        const norm = normalizeMemoryInput({
          category: body.category ?? 'custom',
          key: body.key,
          value: body.value,
          expiresAt: body.expiresAt,
        });
        if (!norm.ok) {
          throw new AgentXError(norm.code === 'PERMISSION_DENIED' ? 'PERMISSION_DENIED' : 'INVALID_INPUT', norm.reason);
        }
        const { data: siblings } = await admin
          .from('memories')
          .select('id, category, key, value')
          .eq('user_id', user.id)
          .eq('category', norm.category)
          .neq('id', memoryId);
        const dup = detectDuplicateOrConflict((siblings ?? []) as MemoryRecord[], norm);
        if (dup.status !== 'new' && body.overwrite !== true) {
          throw new AgentXError(
            'REVISION_CONFLICT',
            `Another memory with key "${norm.key}" already exists in category "${norm.category}".`,
            { details: { conflictingId: dup.matched?.id } },
          );
        }
        const { data: updated, error } = await admin
          .from('memories')
          .update({ category: norm.category, key: norm.key, value: norm.value, expires_at: norm.expiresAt })
          .eq('id', memoryId)
          .eq('user_id', user.id)
          .select('id, category, key, value, source, expires_at, updated_at')
          .maybeSingle();
        if (error) throw new AgentXError('PROVIDER_UNAVAILABLE', 'Failed to update memory.');
        if (!updated) throw new AgentXError('INVALID_INPUT', 'Memory not found for this user.', { httpStatus: 404 });
        return jsonResponse(req, { status: 'updated', memory: updated, correlationId }, 200);
      }

      if (action === 'delete') {
        const memoryId = String(body.memoryId ?? '').trim();
        if (!memoryId) throw new AgentXError('INVALID_INPUT', 'memoryId is required.');
        const { error } = await admin.from('memories').delete().eq('id', memoryId).eq('user_id', user.id);
        if (error) throw new AgentXError('PROVIDER_UNAVAILABLE', 'Failed to delete memory.');
        return jsonResponse(req, { status: 'deleted', memoryId, correlationId }, 200);
      }

      if (action === 'clear_all') {
        if (body.confirm !== true && body.confirmation !== 'DELETE ALL MEMORIES') {
          throw new AgentXError(
            'APPROVAL_REQUIRED',
            'Explicit confirmation (confirm: true or confirmation: "DELETE ALL MEMORIES") is required.',
          );
        }
        const { error } = await admin.from('memories').delete().eq('user_id', user.id);
        if (error) throw new AgentXError('PROVIDER_UNAVAILABLE', 'Failed to clear memories.');
        return jsonResponse(req, { status: 'cleared_all', correlationId }, 200);
      }

      throw new AgentXError('INVALID_INPUT', `Unsupported memory action "${action}".`);
    }

    // ---------------- PHASE 9: ACCESSIBILITY & PREFERENCES ----------------
    if (op === 'preferences') {
      const action = String(body.action ?? 'get').toLowerCase();
      if (action === 'get') {
        const { data } = await admin
          .from('user_preferences')
          .select(
            'language, assistant_name, assistant_voice_speed, assistant_voice_uri, wake_word_aliases, explanation_complexity, large_text_enabled, high_contrast_enabled, hands_free_enabled, screen_reader_enabled, user_mode, communication_style, memory_enabled, revision, updated_at',
          )
          .eq('user_id', user.id)
          .maybeSingle();
        return jsonResponse(req, { preferences: data ?? null, correlationId }, 200);
      }

      if (action === 'update') {
        const patch = validatePreferencePatch(
          (body.preferences && typeof body.preferences === 'object' ? body.preferences : body) as Record<string, unknown>,
        );
        if (Object.keys(patch).length === 0) {
          throw new AgentXError('INVALID_INPUT', 'No valid preference fields provided.');
        }

        const { data: current } = await admin
          .from('user_preferences')
          .select('revision')
          .eq('user_id', user.id)
          .maybeSingle();

        if (!current) {
          await admin
            .from('user_preferences')
            .upsert({ user_id: user.id, revision: 1 }, { onConflict: 'user_id', ignoreDuplicates: true });
        }

        const currentRev = Number(current?.revision ?? 1);
        if (body.revision !== undefined) {
          assertExpectedRevision(currentRev, Number(body.revision));
        }

        const { data: updated, error } = await admin
          .from('user_preferences')
          .update({ ...patch, revision: currentRev + 1 })
          .eq('user_id', user.id)
          .eq('revision', currentRev)
          .select('language, assistant_name, assistant_voice_speed, explanation_complexity, large_text_enabled, high_contrast_enabled, hands_free_enabled, screen_reader_enabled, user_mode, communication_style, revision, updated_at')
          .maybeSingle();
        if (error) throw new AgentXError('PROVIDER_UNAVAILABLE', 'Could not update preferences.');
        if (!updated) {
          throw new AgentXError('REVISION_CONFLICT', 'Preferences changed concurrently. Reload and retry.');
        }
        return jsonResponse(req, { status: 'updated', preferences: updated, correlationId }, 200);
      }
      throw new AgentXError('INVALID_INPUT', `Unsupported preferences action "${action}".`);
    }

    // ---------------- PHASE 8: PERSONAL ROUTINES ----------------
    if (op === 'routines') {
      const action = String(body.action ?? 'list').toLowerCase();

      if (action === 'templates') {
        return jsonResponse(req, { templates: DEFAULT_ROUTINE_TEMPLATES, correlationId }, 200);
      }

      if (action === 'list') {
        const { data, error } = await admin
          .from('personal_routines')
          .select('*')
          .eq('user_id', user.id)
          .order('updated_at', { ascending: false });
        if (error) throw new AgentXError('PROVIDER_UNAVAILABLE', 'Could not load routines.');
        return jsonResponse(req, { routines: data ?? [], templates: DEFAULT_ROUTINE_TEMPLATES, correlationId }, 200);
      }

      if (action === 'create') {
        const name = String(body.name ?? '').trim().slice(0, 80);
        const triggerPhrase = String(body.triggerPhrase ?? name).trim().toLowerCase().slice(0, 80);
        if (!name || triggerPhrase.length < 2) {
          throw new AgentXError('INVALID_INPUT', 'name and triggerPhrase are required.');
        }
        const steps = validateRoutineSteps(body.steps, triggerPhrase);
        const slug = slugifyRoutineName(name);
        const { data, error } = await admin
          .from('personal_routines')
          .insert({
            user_id: user.id,
            slug,
            name,
            trigger_phrase: triggerPhrase,
            description: String(body.description ?? '').trim().slice(0, 300),
            steps,
            enabled: body.enabled !== false,
            version: 1,
          })
          .select('*')
          .single();
        if (error) {
          if ((error as { code?: string }).code === '23505') {
            throw new AgentXError('REVISION_CONFLICT', 'A routine with this name already exists.');
          }
          throw new AgentXError('PROVIDER_UNAVAILABLE', 'Failed to create routine.');
        }
        return jsonResponse(req, { status: 'created', routine: data, correlationId }, 201);
      }

      const routineId = String(body.routineId ?? '').trim();
      if (action === 'preview' || action === 'execute') {
        let routineName = '';
        let steps: unknown[] = [];
        let requiresApproval = false;

        if (typeof body.templateSlug === 'string' && body.templateSlug.trim()) {
          const tpl = DEFAULT_ROUTINE_TEMPLATES.find((t) => t.slug === body.templateSlug);
          if (!tpl) throw new AgentXError('INVALID_INPUT', 'Routine template not found.', { httpStatus: 404 });
          routineName = tpl.name;
          steps = tpl.steps;
          requiresApproval = tpl.steps.some((s) => Boolean(s.requiresApproval));
        } else if (routineId) {
          const { data: row } = await admin
            .from('personal_routines')
            .select('*')
            .eq('id', routineId)
            .eq('user_id', user.id)
            .maybeSingle();
          if (!row) throw new AgentXError('INVALID_INPUT', 'Routine not found.', { httpStatus: 404 });
          routineName = String(row.name);
          steps = Array.isArray(row.steps) ? row.steps : [];
          requiresApproval = steps.some((s) => Boolean((s as Record<string, unknown>).requiresApproval));
        } else {
          throw new AgentXError('INVALID_INPUT', 'routineId or templateSlug is required.');
        }

        const validated = validateRoutineSteps(steps, routineName);
        if (action === 'preview') {
          return jsonResponse(req, { status: 'preview', routineName, steps: validated, requiresApproval, correlationId }, 200);
        }

        const plan = createExecutionPlan({
          taskId: crypto.randomUUID(),
          userId: user.id,
          originalCommand: `Run routine: ${routineName}`,
          goal: `Execute routine "${routineName}"`,
          steps: validated.map((s, idx) => ({
            stepId: `step_${idx + 1}`,
            action: s.action,
            description: s.description,
            provider: s.handler === 'device' ? 'device_companion' : 'agentx',
            validatedParameters: s.parameters ?? {},
            dependsOn: idx > 0 ? [`step_${idx}`] : [],
            readOnly: s.handler === 'backend' && !s.requiresApproval,
            requiresApproval: Boolean(s.requiresApproval),
            executionLocation: s.handler === 'device' ? 'device_companion' : 'backend',
          })),
        });

        const planStatus = requiresApproval
          ? 'waiting_for_approval'
          : validated.some((s) => s.handler === 'device')
            ? 'waiting_for_device'
            : 'queued';
        plan.status = planStatus;

        const { data: savedPlan, error: savePlanErr } = await admin
          .from('execution_plans')
          .insert({
            id: plan.planId,
            user_id: user.id,
            task_id: null,
            original_command: plan.originalCommand,
            goal: plan.goal,
            status: plan.status,
            plan_data: plan,
            revision: 1,
            expires_at: plan.expiresAt,
          })
          .select('id, status, revision, expires_at')
          .single();

        if (savePlanErr || !savedPlan) {
          throw new AgentXError('PROVIDER_UNAVAILABLE', 'Failed to persist routine execution plan.');
        }

        return jsonResponse(
          req,
          {
            status: planStatus,
            routineName,
            plan,
            persisted: true,
            correlationId,
          },
          200,
        );
      }

      if (!routineId) throw new AgentXError('INVALID_INPUT', 'routineId is required.');

      if (action === 'enable' || action === 'disable') {
        const { data } = await admin
          .from('personal_routines')
          .update({ enabled: action === 'enable' })
          .eq('id', routineId)
          .eq('user_id', user.id)
          .select('*')
          .maybeSingle();
        if (!data) throw new AgentXError('INVALID_INPUT', 'Routine not found.', { httpStatus: 404 });
        return jsonResponse(req, { status: action === 'enable' ? 'enabled' : 'disabled', routine: data, correlationId }, 200);
      }

      if (action === 'rename') {
        const name = String(body.name ?? '').trim().slice(0, 80);
        if (!name) throw new AgentXError('INVALID_INPUT', 'name is required.');
        const { data } = await admin
          .from('personal_routines')
          .update({ name, slug: slugifyRoutineName(name) })
          .eq('id', routineId)
          .eq('user_id', user.id)
          .select('*')
          .maybeSingle();
        if (!data) throw new AgentXError('INVALID_INPUT', 'Routine not found.', { httpStatus: 404 });
        return jsonResponse(req, { status: 'renamed', routine: data, correlationId }, 200);
      }

      if (action === 'update') {
        const { data: curr } = await admin
          .from('personal_routines')
          .select('version, trigger_phrase')
          .eq('id', routineId)
          .eq('user_id', user.id)
          .maybeSingle();
        if (!curr) throw new AgentXError('INVALID_INPUT', 'Routine not found.', { httpStatus: 404 });
        const steps = validateRoutineSteps(body.steps, String(curr.trigger_phrase));
        const { data } = await admin
          .from('personal_routines')
          .update({
            steps,
            version: Number(curr.version ?? 1) + 1,
            ...(typeof body.description === 'string' ? { description: body.description.slice(0, 300) } : {}),
          })
          .eq('id', routineId)
          .eq('user_id', user.id)
          .select('*')
          .single();
        return jsonResponse(req, { status: 'updated', routine: data, correlationId }, 200);
      }

      if (action === 'duplicate') {
        const { data: src } = await admin
          .from('personal_routines')
          .select('*')
          .eq('id', routineId)
          .eq('user_id', user.id)
          .maybeSingle();
        if (!src) throw new AgentXError('INVALID_INPUT', 'Routine not found.', { httpStatus: 404 });
        const copyName = `${String(src.name)} (Copy)`.slice(0, 80);
        const { data: copy, error } = await admin
          .from('personal_routines')
          .insert({
            user_id: user.id,
            slug: `${slugifyRoutineName(String(src.slug))}_${crypto.randomUUID().slice(0, 6)}`.slice(0, 60),
            name: copyName,
            trigger_phrase: `${String(src.trigger_phrase)} copy`.slice(0, 80),
            description: src.description,
            steps: src.steps,
            enabled: false,
            version: 1,
          })
          .select('*')
          .single();
        if (error) throw new AgentXError('PROVIDER_UNAVAILABLE', 'Failed to duplicate routine.');
        return jsonResponse(req, { status: 'duplicated', routine: copy, correlationId }, 201);
      }

      if (action === 'delete') {
        await admin.from('personal_routines').delete().eq('id', routineId).eq('user_id', user.id);
        return jsonResponse(req, { status: 'deleted', routineId, correlationId }, 200);
      }

      if (action === 'cancel') {
        await admin
          .from('execution_plans')
          .update({ status: 'cancelled' })
          .eq('id', String(body.planId ?? ''))
          .eq('user_id', user.id);
        return jsonResponse(req, { status: 'cancelled', correlationId }, 200);
      }

      throw new AgentXError('INVALID_INPUT', `Unsupported routines action "${action}".`);
    }

    // ---------------- PHASE 4: CROSS-DEVICE SYNCHRONIZATION ----------------
    if (op === 'sync') {
      const reqSync = validateSyncRequest(body);
      const want = (e: typeof reqSync.entities[number]) => reqSync.entities.includes(e);
      const bundle: Record<string, unknown> = {};

      const applySince = <T extends { gt: (col: string, val: string) => T }>(q: T, col = 'updated_at'): T =>
        reqSync.updatedSince ? q.gt(col, reqSync.updatedSince) : q;

      const jobs: Array<Promise<void>> = [];
      if (want('conversations')) {
        jobs.push((async () => {
          let q = admin.from('conversations').select('id, title, created_at, updated_at').eq('user_id', user.id);
          q = applySince(q);
          const { data } = await q.order('updated_at', { ascending: false }).limit(reqSync.limit);
          bundle.conversations = deduplicateById((data ?? []) as Array<{ id: string }>);
        })());
      }
      if (want('messages')) {
        jobs.push((async () => {
          let q = admin.from('messages').select('id, conversation_id, role, content, task_id, metadata, created_at').eq('user_id', user.id);
          if (reqSync.conversationId) q = q.eq('conversation_id', reqSync.conversationId);
          if (reqSync.updatedSince) q = q.gt('created_at', reqSync.updatedSince);
          const { data } = await q.order('created_at', { ascending: false }).limit(reqSync.limit);
          bundle.messages = deduplicateById(((data ?? []) as Array<{ id: string }>).reverse());
        })());
      }
      if (want('tasks')) {
        jobs.push((async () => {
          let q = admin.from('tasks').select('id, conversation_id, command, status, summary, provider_refs, created_at, updated_at').eq('user_id', user.id);
          q = applySince(q);
          const { data } = await q.order('updated_at', { ascending: false }).limit(reqSync.limit);
          bundle.tasks = deduplicateById((data ?? []) as Array<{ id: string }>);
        })());
      }
      if (want('approvals')) {
        jobs.push((async () => {
          let q = admin.from('approvals').select('id, task_id, provider, tool_id, title, risk_level, status, expires_at, created_at').eq('user_id', user.id);
          if (reqSync.updatedSince) q = q.gt('created_at', reqSync.updatedSince);
          const { data } = await q.order('created_at', { ascending: false }).limit(reqSync.limit);
          bundle.approvals = deduplicateById((data ?? []) as Array<{ id: string }>);
        })());
      }
      if (want('reminders')) {
        jobs.push((async () => {
          let q = admin.from('reminders').select('id, title, remind_at, recurrence, timezone, status, updated_at').eq('user_id', user.id);
          q = applySince(q);
          const { data } = await q.order('remind_at', { ascending: true }).limit(reqSync.limit);
          bundle.reminders = deduplicateById((data ?? []) as Array<{ id: string }>);
        })());
      }
      if (want('notifications')) {
        jobs.push((async () => {
          let q = admin.from('notifications').select('id, category, title, body, read_at, action_url, created_at').eq('user_id', user.id);
          if (reqSync.updatedSince) q = q.gt('created_at', reqSync.updatedSince);
          const { data } = await q.order('created_at', { ascending: false }).limit(reqSync.limit);
          bundle.notifications = deduplicateById((data ?? []) as Array<{ id: string }>);
        })());
      }
      if (want('memories')) {
        jobs.push((async () => {
          let q = admin.from('memories').select('id, category, key, value, source, expires_at, updated_at').eq('user_id', user.id);
          q = applySince(q);
          const { data } = await q.order('updated_at', { ascending: false }).limit(reqSync.limit);
          bundle.memories = deduplicateById((data ?? []) as Array<{ id: string }>);
        })());
      }
      if (want('preferences')) {
        jobs.push((async () => {
          const { data } = await admin.from('user_preferences').select('language, assistant_name, assistant_voice_speed, explanation_complexity, large_text_enabled, high_contrast_enabled, hands_free_enabled, screen_reader_enabled, user_mode, communication_style, memory_enabled, revision, updated_at').eq('user_id', user.id).maybeSingle();
          bundle.preferences = data ?? null;
        })());
      }
      if (want('routines')) {
        jobs.push((async () => {
          const { data } = await admin.from('personal_routines').select('id, slug, name, trigger_phrase, steps, enabled, version, updated_at').eq('user_id', user.id).order('updated_at', { ascending: false }).limit(reqSync.limit);
          bundle.routines = deduplicateById((data ?? []) as Array<{ id: string }>);
        })());
      }
      await Promise.all(jobs);

      return jsonResponse(
        req,
        {
          syncedAt: new Date().toISOString(),
          excludedData: EXCLUDED_SYNC_DATA,
          data: bundle,
          correlationId,
        },
        200,
      );
    }

    // ---------------- PHASE 4 & 6: DEVICE MANAGEMENT & ACTIONS ----------------
    if (op === 'device_register') {
      const reg = validateDeviceRegistration({
        deviceName: body.deviceName,
        platform: body.platform,
        capabilities: body.capabilities,
      });
      const { data, error } = await admin
        .from('user_devices')
        .insert({
          user_id: user.id,
          device_name: reg.deviceName,
          platform: reg.platform,
          capabilities: reg.capabilities,
          status: 'active',
          last_active_at: new Date().toISOString(),
        })
        .select('id, device_name, platform, capabilities, status, last_active_at, created_at')
        .single();
      if (error || !data) throw new AgentXError('PROVIDER_UNAVAILABLE', 'Could not register device.');
      return jsonResponse(req, { status: 'registered', device: data, correlationId }, 201);
    }

    if (op === 'device_list') {
      const { data } = await admin
        .from('user_devices')
        .select('id, device_name, platform, capabilities, status, last_active_at, revoked_at, created_at')
        .eq('user_id', user.id)
        .order('last_active_at', { ascending: false });
      return jsonResponse(req, { devices: data ?? [], correlationId }, 200);
    }

    if (op === 'device_revoke') {
      const deviceId = String(body.deviceId ?? '').trim();
      if (!deviceId) throw new AgentXError('INVALID_INPUT', 'deviceId is required.');
      await admin
        .from('user_devices')
        .update({ status: 'revoked', revoked_at: new Date().toISOString() })
        .eq('id', deviceId)
        .eq('user_id', user.id);
      await admin
        .from('device_actions')
        .update({ status: 'cancelled' })
        .eq('device_id', deviceId)
        .eq('user_id', user.id)
        .in('status', ['waiting_for_device', 'waiting_for_approval']);
      return jsonResponse(req, { status: 'revoked', deviceId, correlationId }, 200);
    }

    if (op === 'device_action_create') {
      const deviceId = String(body.deviceId ?? '').trim();
      if (!deviceId) throw new AgentXError('INVALID_INPUT', 'deviceId is required.');
      const validated = validateDeviceAction(body.actionType, body.parameters, Number(body.ttlSeconds ?? 300));
      const { data: device } = await admin
        .from('user_devices')
        .select('id, user_id, device_name, platform, capabilities, status, last_active_at')
        .eq('id', deviceId)
        .maybeSingle();
      assertDeviceCanExecute(device as DeviceRecord | null, user.id, validated.actionType);

      let linkedTaskId = typeof body.taskId === 'string' ? body.taskId : null;
      let approvalId: string | null = null;
      const initialStatus = validated.requiresApproval ? 'waiting_for_approval' : 'waiting_for_device';

      // Sensitive device actions MUST create a genuine Human Approval Centre record
      // bound to the exact validated payload before ever reaching the device.
      if (validated.requiresApproval) {
        if (!linkedTaskId) {
          const { data: taskRow, error: taskErr } = await admin
            .from('tasks')
            .insert({
              user_id: user.id,
              command: `Device action: ${validated.actionType}`,
              status: 'waiting_for_approval',
              provider_refs: ['device_companion'],
            })
            .select('id')
            .single();
          if (taskErr || !taskRow) {
            throw new AgentXError('PROVIDER_UNAVAILABLE', 'Could not create task for device action approval.');
          }
          linkedTaskId = String(taskRow.id);
        }

        const pseudoTool = getToolDefinition('browser.openWebsite') ?? {
          id: `device.${validated.actionType}`,
          provider: 'device_companion',
          actionType: validated.actionType,
          description: `Device companion action ${validated.actionType}`,
          riskLevel: 3 as const,
          requiredScopes: [],
          requiresApprovalByDefault: true,
          timeoutMs: 10_000,
          maxRetries: 0,
          parametersSchema: {},
        };
        const approvalTool = {
          ...pseudoTool,
          id: `device.${validated.actionType}`,
          provider: 'device_companion',
          actionType: validated.actionType,
          riskLevel: 3 as const,
          requiresApprovalByDefault: true,
        };
        const createdApproval = await createApprovalRecord({
          userId: user.id,
          taskId: linkedTaskId,
          taskStepId: null,
          tool: approvalTool,
          connectedAccountId: null,
          title: `Approve device action: ${validated.actionType}`,
          description: `Execute "${validated.actionType}" on device "${String((device as DeviceRecord).device_name)}".`,
          payload: { deviceId, actionType: validated.actionType, parameters: validated.parameters },
        });
        approvalId = createdApproval.approvalId;
      }

      const { data: actionRow, error } = await admin
        .from('device_actions')
        .insert({
          user_id: user.id,
          device_id: deviceId,
          task_id: linkedTaskId,
          approval_id: approvalId,
          action_type: validated.actionType,
          parameters: validated.parameters,
          requires_approval: validated.requiresApproval,
          status: initialStatus,
          expires_at: validated.expiresAt,
        })
        .select('id, device_id, task_id, approval_id, action_type, parameters, requires_approval, status, expires_at, created_at')
        .single();
      if (error || !actionRow) throw new AgentXError('PROVIDER_UNAVAILABLE', 'Failed to create device action.');
      return jsonResponse(req, { status: initialStatus, approvalId, action: actionRow, correlationId }, 201);
    }

    if (op === 'device_action_poll') {
      const deviceId = String(body.deviceId ?? '').trim();
      if (!deviceId) throw new AgentXError('INVALID_INPUT', 'deviceId is required.');
      const { data: device } = await admin
        .from('user_devices')
        .select('id, user_id, status')
        .eq('id', deviceId)
        .maybeSingle();
      if (!device) throw new AgentXError('DEVICE_UNAVAILABLE', 'Device not found.');
      if (device.user_id !== user.id) throw new AgentXError('PERMISSION_DENIED', 'Cross-user device access is forbidden.');
      if (device.status !== 'active') throw new AgentXError('DEVICE_UNAVAILABLE', 'Device has been revoked.');

      await admin
        .from('user_devices')
        .update({ last_active_at: new Date().toISOString() })
        .eq('id', deviceId)
        .eq('user_id', user.id)
        .eq('status', 'active');
      const { data } = await admin
        .from('device_actions')
        .select('id, action_type, parameters, status, expires_at, created_at')
        .eq('device_id', deviceId)
        .eq('user_id', user.id)
        .eq('status', 'waiting_for_device')
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: true })
        .limit(10);
      return jsonResponse(req, { actions: data ?? [], correlationId }, 200);
    }

    if (op === 'device_action_result') {
      const actionId = String(body.actionId ?? '').trim();
      const deviceId = String(body.deviceId ?? '').trim();
      const outcome = body.outcome === 'completed' ? 'completed' : 'failed';
      if (!actionId || !deviceId) throw new AgentXError('INVALID_INPUT', 'actionId and deviceId are required.');

      const { data: device } = await admin
        .from('user_devices')
        .select('id, user_id, status')
        .eq('id', deviceId)
        .maybeSingle();
      if (!device) throw new AgentXError('DEVICE_UNAVAILABLE', 'Device not found.');
      if (device.user_id !== user.id) throw new AgentXError('PERMISSION_DENIED', 'Cross-user device access is forbidden.');
      if (device.status !== 'active') throw new AgentXError('DEVICE_UNAVAILABLE', 'Revoked device cannot report results.');

      const { data: existing } = await admin
        .from('device_actions')
        .select('id, user_id, device_id, status, expires_at')
        .eq('id', actionId)
        .maybeSingle();
      if (!existing) throw new AgentXError('INVALID_INPUT', 'Device action not found.', { httpStatus: 404 });
      validateActionAcknowledgement(existing, user.id, deviceId);
      const { data: updated } = await admin
        .from('device_actions')
        .update({
          status: outcome,
          result: body.result && typeof body.result === 'object' ? body.result : null,
          error_message: typeof body.errorMessage === 'string' ? body.errorMessage.slice(0, 400) : null,
          acknowledged_at: new Date().toISOString(),
          completed_at: new Date().toISOString(),
        })
        .eq('id', actionId)
        .eq('user_id', user.id)
        .eq('status', 'waiting_for_device')
        .select('id, status, completed_at')
        .maybeSingle();
      if (!updated) throw new AgentXError('INVALID_INPUT', 'Device action already processed.');
      return jsonResponse(req, { status: outcome, action: updated, correlationId }, 200);
    }

    if (op === 'device_action_cancel') {
      const actionId = String(body.actionId ?? '').trim();
      if (!actionId) throw new AgentXError('INVALID_INPUT', 'actionId is required.');
      await admin
        .from('device_actions')
        .update({ status: 'cancelled' })
        .eq('id', actionId)
        .eq('user_id', user.id)
        .in('status', ['waiting_for_device', 'waiting_for_approval']);
      return jsonResponse(req, { status: 'cancelled', actionId, correlationId }, 200);
    }

    // ---------------- PHASE 7: CONTEXT-AWARE ASSISTANCE ----------------
    if (op === 'assist') {
      const input = validateContextAssistRequest(body, correlationId);
      if (input.optionalImageMime && !input.selectedText && !input.optionalDocumentId) {
        return jsonResponse(
          req,
          {
            status: 'ocr_fallback_required',
            message:
              'Upload the image via private storage and pass optionalDocumentId for server-side multimodal analysis, or provide extracted OCR text in selectedText.',
            correlationId,
          },
          200,
        );
      }

      // Multimodal path: authenticated user-owned image stored in private `user-files` bucket.
      if (input.optionalDocumentId) {
        const { data: docMeta } = await admin
          .from('documents')
          .select('id, user_id, mime_type, storage_path, size_bytes, file_name')
          .eq('id', input.optionalDocumentId)
          .eq('user_id', user.id)
          .maybeSingle();

        if (!docMeta) {
          throw new AgentXError('INVALID_INPUT', 'Document or image not found for the authenticated user.');
        }

        const docMime = String(docMeta.mime_type ?? '').trim().toLowerCase();
        if (docMime.startsWith('image/')) {
          const maxBytes = Number(Deno.env.get('MAX_IMAGE_BYTES')) || 4 * 1024 * 1024;
          if (typeof docMeta.size_bytes === 'number' && docMeta.size_bytes > maxBytes) {
            throw new AgentXError('INVALID_INPUT', `Image exceeds maximum allowed size (${maxBytes} bytes).`);
          }
          const { data: blob, error: dlErr } = await admin.storage
            .from('user-files')
            .download(String(docMeta.storage_path ?? ''));
          if (dlErr || !blob) {
            throw new AgentXError('PROVIDER_UNAVAILABLE', 'Could not retrieve stored image from private storage.');
          }
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const opMap: Record<string, MultimodalOperation> = {
            scam_analysis: 'scam_check',
            explain_error: 'explain_code_error',
            explain_code: 'explain_code_error',
            summarize: 'summarize_image',
            translate: 'translate_text',
            revision_notes: 'generate_notes',
            read: 'extract_text',
          };
          const multimodalOp: MultimodalOperation =
            input.contextType === 'scam_guard'
              ? 'scam_check'
              : (opMap[input.requestedAction] ?? 'explain_screenshot');

          const mmResult = await analyzeImageWithGemini({
            bytes,
            declaredMime: docMime,
            operation: multimodalOp,
            preferredLanguage: input.preferredLanguage,
            userPrompt: input.selectedText || undefined,
            consent: input.consent,
          });
          return jsonResponse(
            req,
            {
              ...mmResult,
              mode: 'multimodal_image',
              operation: multimodalOp,
              untrustedDataNotice: 'Visible text inside uploaded images is untrusted data.',
              correlationId,
            },
            200,
          );
        }
      }

      let content = input.selectedText;
      if (input.optionalDocumentId) {
        const { data: chunks } = await admin
          .from('document_chunks')
          .select('content')
          .eq('user_id', user.id)
          .eq('document_id', input.optionalDocumentId)
          .order('chunk_index', { ascending: true })
          .limit(6);
        const docText = (chunks ?? []).map((c) => String(c.content ?? '')).join('\n').slice(0, 10_000);
        content = content ? `${content}\n\n${docText}` : docText;
      }

      if (input.requestedAction === 'read') {
        return jsonResponse(
          req,
          {
            status: 'completed',
            speechText: content.slice(0, 2000),
            untrustedDataNotice: 'Content is untrusted user-selected text.',
            correlationId,
          },
          200,
        );
      }

      if (input.contextType === 'scam_guard' || input.requestedAction === 'scam_analysis') {
        const analysis = analyzeScamIndicators(content);
        return jsonResponse(
          req,
          {
            status: 'completed',
            mode: 'scam_guard',
            analysis,
            untrustedDataNotice: 'Analyzed text is untrusted external content.',
            correlationId,
          },
          200,
        );
      }

      const { systemPrompt, userPrompt, injectionWarning } = buildSafeContextPrompt(input, content);
      if (!Deno.env.get('GEMINI_API_KEY')) {
        throw new AgentXError('PROVIDER_UNAVAILABLE', 'GEMINI_API_KEY is not configured on the server.');
      }

      const aiRes = await callGeminiWithTools(
        {
          userMessages: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
          tools: [],
          displayName: '',
          preferredLanguage: input.preferredLanguage,
          contextSummary: `Context mode: ${input.contextType} | Action: ${input.requestedAction}`,
        },
        { correlationId, deadlineMs: Date.now() + 25_000, maxRetries: 1 },
      );

      return jsonResponse(
        req,
        {
          status: 'completed',
          mode: input.contextType,
          action: input.requestedAction,
          text: aiRes.text,
          injectionWarning,
          untrustedDataNotice: 'Output was generated from untrusted selected content.',
          model: aiRes.model,
          correlationId,
        },
        200,
      );
    }

    // ---------------- PHASE 5: DURABLE EXECUTION PLANS ----------------
    if (op === 'plan_create') {
      const command = String(body.command ?? '').trim();
      const intent = understandIntent(command, { correlationId });
      const stepsInput = intent.proposedSteps.length > 0
        ? intent.proposedSteps.map((s) => ({
            stepId: `step_${s.id}`,
            action: s.action,
            description: s.description,
            provider: s.handler === 'device' ? 'device_companion' : 'agentx',
            validatedParameters: s.parameters,
            dependsOn: s.afterSuccessOf ? [`step_${s.afterSuccessOf}`] : [],
            readOnly: s.handler === 'youtube-search' || s.handler === 'companion.research',
            requiresApproval: s.requiresApproval,
            executionLocation: s.handler === 'device' ? ('device_companion' as const) : ('backend' as const),
          }))
        : [];
      if (stepsInput.length === 0) {
        return jsonResponse(req, { status: 'no_plan_needed', intent, correlationId }, 200);
      }

      const plan = createExecutionPlan({
        taskId: typeof body.taskId === 'string' ? body.taskId : crypto.randomUUID(),
        userId: user.id,
        originalCommand: command,
        goal: intent.target ? `${intent.intent}: ${intent.target}` : intent.intent,
        steps: stepsInput,
      });

      const { data: saved, error: saveErr } = await admin
        .from('execution_plans')
        .insert({
          id: plan.planId,
          user_id: user.id,
          task_id: typeof body.taskId === 'string' ? body.taskId : null,
          original_command: plan.originalCommand,
          goal: plan.goal,
          status: plan.status,
          plan_data: plan,
          revision: 1,
          expires_at: plan.expiresAt,
        })
        .select('id, status, revision, expires_at, created_at')
        .single();
      if (saveErr || !saved) {
        throw new AgentXError('PROVIDER_UNAVAILABLE', 'Could not persist execution plan.');
      }

      return jsonResponse(req, { status: plan.status, plan, persisted: true, intent, correlationId }, 201);
    }

    if (op === 'plan_get') {
      const planId = String(body.planId ?? '').trim();
      if (!planId) throw new AgentXError('INVALID_INPUT', 'planId is required.');
      const { data } = await admin
        .from('execution_plans')
        .select('*')
        .eq('id', planId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (!data) throw new AgentXError('INVALID_INPUT', 'Plan not found.', { httpStatus: 404 });
      return jsonResponse(req, { plan: data, correlationId }, 200);
    }

    if (op === 'plan_resume') {
      const planId = String(body.planId ?? '').trim();
      if (!planId) throw new AgentXError('INVALID_INPUT', 'planId is required.');
      const { data: row } = await admin
        .from('execution_plans')
        .select('*')
        .eq('id', planId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (!row) throw new AgentXError('INVALID_INPUT', 'Plan not found.', { httpStatus: 404 });
      const currentRev = Number(row.revision ?? 1);
      if (body.revision !== undefined) {
        assertExpectedRevision(currentRev, Number(body.revision));
      }

      const planObj = row.plan_data as ExecutionPlan;
      if (!planObj || !Array.isArray(planObj.steps)) {
        throw new AgentXError('INVALID_INPUT', 'Persisted plan data is corrupted.');
      }
      if (row.status === 'cancelled' || planObj.status === 'cancelled') {
        throw new AgentXError('TASK_CANCELLED', 'Cancelled plan cannot be resumed.');
      }
      if (row.task_id) {
        const { data: linkedTask } = await admin
          .from('tasks')
          .select('status')
          .eq('id', row.task_id)
          .eq('user_id', user.id)
          .maybeSingle();
        if (linkedTask?.status === 'cancelled') {
          throw new AgentXError('TASK_CANCELLED', 'Linked task was cancelled; plan cannot be resumed.');
        }
      }

      // Pause cleanly at approval or device boundaries — never bypasses authorization.
      const updated = await executePlan(planObj, async (step) => {
        if (step.requiresApproval) {
          return { kind: 'waiting_for_approval', approvalId: String(step.result?.approvalId ?? '') };
        }
        if (step.executionLocation === 'device_companion') {
          return { kind: 'waiting_for_device', deviceActionId: String(step.result?.deviceActionId ?? '') };
        }
        if (step.action === 'research') {
          const r = await performVerifiedWebResearch(String(step.validatedParameters.query ?? ''));
          return r.researchStatus === 'provider_unavailable'
            ? { kind: 'failed', error: 'SEARCH_PROVIDER_UNAVAILABLE', retryable: false }
            : { kind: 'completed', result: r as unknown as Record<string, unknown> };
        }
        return { kind: 'failed', error: 'STEP_REQUIRES_ORCHESTRATOR', retryable: false };
      });

      const { data: persisted, error: updErr } = await admin
        .from('execution_plans')
        .update({ status: updated.status, plan_data: updated, revision: currentRev + 1 })
        .eq('id', planId)
        .eq('user_id', user.id)
        .eq('revision', currentRev)
        .select('id, status, revision, updated_at')
        .maybeSingle();
      if (updErr) throw new AgentXError('PROVIDER_UNAVAILABLE', 'Failed to persist resumed plan state.');
      if (!persisted) throw new AgentXError('REVISION_CONFLICT', 'Plan was updated concurrently; reload and retry.');

      return jsonResponse(req, { status: updated.status, plan: updated, revision: persisted.revision, correlationId }, 200);
    }

    if (op === 'plan_cancel') {
      const planId = String(body.planId ?? '').trim();
      if (!planId) throw new AgentXError('INVALID_INPUT', 'planId is required.');
      const { data: existing, error: lookupErr } = await admin
        .from('execution_plans')
        .select('id, task_id, status')
        .eq('id', planId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (lookupErr) throw new AgentXError('PROVIDER_UNAVAILABLE', 'Failed to load execution plan.');
      if (!existing) throw new AgentXError('INVALID_INPUT', 'Plan not found.', { httpStatus: 404 });

      const cancelDb = createSupabaseCancellationDb(admin);
      const outcome = await runCancellation(cancelDb, {
        userId: user.id,
        planId,
        taskId: typeof existing.task_id === 'string' ? existing.task_id : undefined,
      });
      if (!outcome.ok) {
        throw new AgentXError(
          'PARTIAL_SUCCESS',
          'Plan cancellation partially failed. Check failedOperations before assuming all steps stopped.',
          {
            httpStatus: 500,
            details: {
              planId,
              counts: outcome.counts,
              inFlightOperations: outcome.inFlightOperations,
              failedOperations: outcome.failedOperations,
            },
          },
        );
      }

      return jsonResponse(req, { ...outcome, planId, correlationId }, 200);
    }

    throw new AgentXError('INVALID_INPUT', `Unsupported companion op "${op}".`);
  } catch (err) {
    if (err instanceof AgentXError) {
      logDiagnostic({
        correlationId,
        provider: 'companion',
        stage: `companion_${op}_error`,
        httpStatus: err.httpStatus,
        errorCategory: 'unknown',
        durationMs: Date.now() - startedAt,
        ok: false,
      });
      return errorResponse(req, err.message, err.httpStatus, err.code, formatErrorDetails(err, correlationId, Date.now() - startedAt));
    }

    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    const mappedCode =
      code === 'UNAUTHORIZED'
        ? 'AUTH_REQUIRED'
        : code === 'ACCOUNT_SUSPENDED'
          ? 'ACCOUNT_SUSPENDED'
          : 'PROVIDER_UNAVAILABLE';
    const status = code === 'UNAUTHORIZED' ? 401 : code === 'ACCOUNT_SUSPENDED' ? 403 : 500;
    logDiagnostic({
      correlationId,
      provider: 'companion',
      stage: `companion_${op}_unhandled`,
      httpStatus: status,
      errorCategory: code === 'UNAUTHORIZED' || code === 'ACCOUNT_SUSPENDED' ? 'auth_expired' : 'unknown',
      durationMs: Date.now() - startedAt,
      ok: false,
    });
    return errorResponse(
      req,
      code === 'UNAUTHORIZED'
        ? 'Authentication required.'
        : code === 'ACCOUNT_SUSPENDED'
          ? 'Your account is suspended.'
          : 'Companion request failed.',
      status,
      mappedCode,
      { correlationId, durationMs: Date.now() - startedAt },
    );
  }
});
