/**
 * Background Automation Execution Engine for `automation-run`.
 *
 * Reuses existing trusted AgentX modules (TOOL_REGISTRY, executeTool,
 * evaluatePermission, createApprovalRecord, validateDeviceAction,
 * assertDeviceCanExecute, classifyProviderFailure, sanitizeToolResultForGemini)
 * with full dependency injection so regression tests run without real external
 * side effects.
 *
 * Safety guarantees:
 * 1. Validates every step against TOOL_REGISTRY or ALLOWED_DEVICE_ACTIONS.
 *    Never executes arbitrary shell commands or unregistered tools.
 * 2. Executes ONLY authorized read-only operations (plus safe URL validation
 *    for browser.openWebsite returning ACTION_READY).
 * 3. NEVER silently sends emails, creates calendar events, or performs
 *    external write mutations in the background — creates a formal approval
 *    record bound to user_id and payload hash and pauses (`waiting_approval`).
 * 4. Queues authorized desktop companion actions into `device_actions` with
 *    `status = 'waiting_for_device'` only after ownership, active, capability,
 *    and online-freshness verification (never claims opened on device).
 * 5. Checkpoints `completed_steps` after each step so worker crashes, lease
 *    expiry, or retries NEVER replay already-completed steps.
 * 6. Cooperatively checks cancellation / manual pause between steps.
 * 7. Detects expired OAuth credentials (`requiresReconnect`) and pauses with
 *    `waiting_connection` + `pause_reason = 'missing_provider'`.
 */

import { getToolDefinition, type ToolDefinition } from './tools/registry.ts';
import {
  assertDeviceCanExecute,
  type DeviceActionType,
  type DeviceRecord,
  validateDeviceAction,
} from './intelligence/deviceCompanion.ts';
import { classifyProviderFailure, sanitizeToolResultForGemini } from './diagnostics.ts';
import { isSafePublicUrl } from './validation.ts';
import { AgentXError } from './intelligence/errors.ts';

export interface AutomationPlanStep {
  stepId?: string;
  id?: string;
  toolId?: string;
  actionType?: string;
  deviceId?: string;
  provider?: string;
  title?: string;
  args?: Record<string, unknown>;
  parameters?: Record<string, unknown>;
  requiresApproval?: boolean;
}

export type StepExecutionStatus =
  | 'completed'
  | 'waiting_approval'
  | 'waiting_for_device'
  | 'waiting_connection'
  | 'action_ready'
  | 'denied'
  | 'unsupported'
  | 'device_unavailable'
  | 'failed';

export interface PersistedAutomationStep {
  stepKey: string;
  index: number;
  kind: 'tool' | 'device' | 'unknown';
  toolId?: string;
  actionType?: string;
  provider?: string;
  title: string;
  status: StepExecutionStatus;
  summary: string;
  resultExcerpt?: string;
  deviceActionId?: string;
  approvalId?: string;
  errorCode?: string;
  requiresReconnect?: boolean;
  completedAt: string;
}

export interface ConnectedAccountLite {
  id: string;
  provider: string;
  account_label: string;
  account_identity: string;
  is_default: boolean;
  status: string;
  granted_scopes: string[];
}

export interface ExistingRunSnapshot {
  id?: string;
  task_id?: string | null;
  pending_approval_id?: string | null;
  completed_steps?: PersistedAutomationStep[] | null;
  tools_used?: string[] | null;
  providers_used?: string[] | null;
}

export interface AutomationExecutionDeps {
  getConnectedAccount(userId: string, provider: string): Promise<ConnectedAccountLite | null>;
  evaluatePermission(
    userId: string,
    tool: ToolDefinition,
    connectedAccountId: string | null,
    args: Record<string, unknown>,
    options?: { requireFreshApproval?: boolean },
  ): Promise<{ outcome: 'allow' | 'require_approval' | 'deny'; reason: string }>;
  ensureApprovalTask(params: {
    userId: string;
    automationId: string;
    automationName: string;
    idempotencyKey: string;
    command: string;
  }): Promise<string>;
  createApprovalRecord(params: {
    userId: string;
    taskId: string;
    taskStepId: string | null;
    tool: ToolDefinition;
    connectedAccountId: string | null;
    title: string;
    description: string;
    payload: Record<string, unknown>;
    ttlMinutes?: number;
  }): Promise<{ approvalId: string; payloadHash: string }>;
  executeTool(
    userId: string,
    toolId: string,
    args: Record<string, unknown>,
    connectedAccount: ConnectedAccountLite | null,
    options?: { correlationId?: string },
  ): Promise<Record<string, unknown>>;
  getDeviceForUser(userId: string, deviceId?: string, capability?: DeviceActionType): Promise<DeviceRecord | null>;
  queueDeviceAction(params: {
    userId: string;
    deviceId: string;
    taskId: string | null;
    approvalId: string | null;
    actionType: DeviceActionType;
    parameters: Record<string, unknown>;
    requiresApproval: boolean;
    expiresAt: string;
    status: 'waiting_for_device' | 'waiting_for_approval';
  }): Promise<{ id: string }>;
  persistRunProgress(params: {
    automationId: string;
    userId: string;
    idempotencyKey: string;
    status:
      | 'running'
      | 'waiting_approval'
      | 'waiting_connection'
      | 'completed'
      | 'partially_completed'
      | 'failed'
      | 'cancelled';
    retryCount: number;
    durationMs: number;
    toolsUsed: string[];
    providersUsed: string[];
    completedSteps: PersistedAutomationStep[];
    taskId: string | null;
    pendingApprovalId: string | null;
    resultSummary: string;
    errorMessage: string | null;
    completedAt: string | null;
  }): Promise<{ id: string }>;
  isCancelledOrManuallyPaused(jobId: string, automationId: string, userId: string): Promise<boolean>;
  now?: () => Date;
  correlationId?: string;
}

export interface AutomationExecutionResult {
  runId: string | null;
  status:
    | 'waiting_approval'
    | 'waiting_connection'
    | 'completed'
    | 'partially_completed'
    | 'failed'
    | 'cancelled';
  shouldRetry: boolean;
  summary: string;
  errorMessage: string | null;
  missingProvider: string | null;
  pendingApprovalId: string | null;
  taskId: string | null;
  toolsUsed: string[];
  providersUsed: string[];
  completedSteps: PersistedAutomationStep[];
  queuedDeviceActionCount: number;
  skippedReplayedSteps: number;
}

const INTERNAL_PROVIDERS = new Set([
  'agentx',
  'internal',
  'memory',
  'documents',
  'notifications',
  'reminders',
  'security',
  'browser',
]);

const SKIP_REPLAY_STATUSES = new Set<StepExecutionStatus>([
  'completed',
  'waiting_for_device',
  'waiting_approval',
  'action_ready',
  'denied',
  'unsupported',
]);

function makeStepKey(step: AutomationPlanStep, index: number): string {
  const explicit = (step.stepId ?? step.id ?? '').trim();
  if (explicit) return explicit.slice(0, 80);
  const name = (step.actionType ?? step.toolId ?? 'unknown').trim().slice(0, 60);
  return `step_${index}_${name}`;
}

function summarizeResult(data: Record<string, unknown>): string {
  const sanitized = sanitizeToolResultForGemini(data);
  const str = JSON.stringify(sanitized);
  return str.length > 600 ? `${str.slice(0, 597)}...` : str;
}

function isDeviceStep(step: AutomationPlanStep): boolean {
  if (typeof step.actionType === 'string' && step.actionType.trim().length > 0) return true;
  if (typeof step.toolId === 'string' && step.toolId.startsWith('device.')) return true;
  return false;
}

function buildDeviceApprovalTool(actionType: string): ToolDefinition {
  return {
    id: `device.${actionType}`,
    provider: 'device_companion',
    actionType: 'device_control',
    description: `Execute sensitive desktop companion action "${actionType}" on an authorized device.`,
    riskLevel: 3,
    requiredScopes: [],
    requiresApprovalByDefault: true,
    timeoutMs: 10000,
    maxRetries: 0,
    parametersSchema: { type: 'OBJECT', properties: {} },
  };
}

export async function executeAutomationPlan(params: {
  jobId: string;
  automation: {
    id: string;
    user_id: string;
    name: string;
    action_plan: unknown;
    providers?: unknown;
  };
  idempotencyKey: string;
  attempts: number;
  existingRun?: ExistingRunSnapshot | null;
  deps: AutomationExecutionDeps;
}): Promise<AutomationExecutionResult> {
  const { jobId, automation, idempotencyKey, attempts, existingRun, deps } = params;
  const nowFn = deps.now ?? (() => new Date());
  const startedAt = nowFn().getTime();
  const correlationId = deps.correlationId ?? `auto-${idempotencyKey.slice(0, 24)}`;

  const rawPlan = Array.isArray(automation.action_plan)
    ? (automation.action_plan as AutomationPlanStep[])
    : [];

  const retryCount = Math.max(0, attempts - 1);
  const completedSteps: PersistedAutomationStep[] = Array.isArray(existingRun?.completed_steps)
    ? [...existingRun!.completed_steps!]
    : [];
  const priorByKey = new Map<string, PersistedAutomationStep>();
  for (const s of completedSteps) {
    priorByKey.set(s.stepKey, s);
  }
  const toolsUsed = new Set<string>(Array.isArray(existingRun?.tools_used) ? existingRun!.tools_used! : []);
  const providersUsed = new Set<string>(Array.isArray(existingRun?.providers_used) ? existingRun!.providers_used! : []);
  let taskId: string | null = existingRun?.task_id ?? null;
  let pendingApprovalId: string | null = existingRun?.pending_approval_id ?? null;
  let runId: string | null = existingRun?.id ?? null;
  let queuedDeviceActionCount = completedSteps.filter((s) => s.status === 'waiting_for_device').length;
  let skippedReplayedSteps = 0;

  const upsertStep = (entry: PersistedAutomationStep) => {
    const idx = completedSteps.findIndex((s) => s.stepKey === entry.stepKey);
    if (idx >= 0) completedSteps[idx] = entry;
    else completedSteps.push(entry);
    priorByKey.set(entry.stepKey, entry);
  };

  const checkpoint = async (
    status:
      | 'running'
      | 'waiting_approval'
      | 'waiting_connection'
      | 'completed'
      | 'partially_completed'
      | 'failed'
      | 'cancelled',
    summary: string,
    errorMessage: string | null,
    isTerminal: boolean,
  ) => {
    const persisted = await deps.persistRunProgress({
      automationId: automation.id,
      userId: automation.user_id,
      idempotencyKey,
      status,
      retryCount,
      durationMs: Math.max(0, nowFn().getTime() - startedAt),
      toolsUsed: Array.from(toolsUsed),
      providersUsed: Array.from(providersUsed),
      completedSteps,
      taskId,
      pendingApprovalId,
      resultSummary: summary,
      errorMessage,
      completedAt: isTerminal ? nowFn().toISOString() : null,
    });
    runId = persisted.id;
  };

  // Empty action plan: nothing external to run.
  if (rawPlan.length === 0) {
    const summary = 'Schedule triggered successfully (no external action steps configured).';
    await checkpoint('completed', summary, null, true);
    return {
      runId,
      status: 'completed',
      shouldRetry: false,
      summary,
      errorMessage: null,
      missingProvider: null,
      pendingApprovalId,
      taskId,
      toolsUsed: [],
      providersUsed: [],
      completedSteps: [],
      queuedDeviceActionCount: 0,
      skippedReplayedSteps: 0,
    };
  }

  for (let i = 0; i < rawPlan.length; i++) {
    const step = rawPlan[i] ?? {};
    const stepKey = makeStepKey(step, i);
    const title = String(step.title ?? step.actionType ?? step.toolId ?? `Step ${i + 1}`).slice(0, 120);

    // 1. Replay prevention: preserve already-finished / paused steps across retries & lease recovery.
    const prior = priorByKey.get(stepKey);
    if (prior && SKIP_REPLAY_STATUSES.has(prior.status)) {
      skippedReplayedSteps++;
      if (prior.status === 'waiting_approval' && pendingApprovalId) {
        return {
          runId,
          status: 'waiting_approval',
          shouldRetry: false,
          summary: prior.summary,
          errorMessage: null,
          missingProvider: null,
          pendingApprovalId,
          taskId,
          toolsUsed: Array.from(toolsUsed),
          providersUsed: Array.from(providersUsed),
          completedSteps,
          queuedDeviceActionCount,
          skippedReplayedSteps,
        };
      }
      continue;
    }

    // 2. Cooperative cancellation / manual pause check before every step.
    if (await deps.isCancelledOrManuallyPaused(jobId, automation.id, automation.user_id)) {
      const summary = `Cancelled before step "${title}". Completed ${completedSteps.filter((s) => s.status === 'completed').length} prior step(s).`;
      await checkpoint('cancelled', summary, 'cancelled_mid_run', true);
      return {
        runId,
        status: 'cancelled',
        shouldRetry: false,
        summary,
        errorMessage: 'cancelled_mid_run',
        missingProvider: null,
        pendingApprovalId,
        taskId,
        toolsUsed: Array.from(toolsUsed),
        providersUsed: Array.from(providersUsed),
        completedSteps,
        queuedDeviceActionCount,
        skippedReplayedSteps,
      };
    }

    // 3. Desktop / device companion step.
    if (isDeviceStep(step)) {
      const rawActionType = step.actionType ?? String(step.toolId ?? '').replace(/^device\./, '');
      const rawParams = step.parameters ?? step.args ?? {};
      let validated;
      try {
        validated = validateDeviceAction(rawActionType, rawParams);
      } catch (err) {
        const msg = err instanceof AgentXError ? err.message : 'Unsupported or unsafe device action.';
        const code = err instanceof AgentXError ? err.code : 'UNSUPPORTED_ACTION';
        upsertStep({
          stepKey,
          index: i,
          kind: 'device',
          actionType: rawActionType,
          provider: 'device_companion',
          title,
          status: code === 'PERMISSION_DENIED' ? 'denied' : 'unsupported',
          summary: msg,
          errorCode: code,
          completedAt: nowFn().toISOString(),
        });
        await checkpoint('running', `Skipped unsafe/unsupported device step "${title}".`, msg, false);
        continue;
      }

      if (validated.requiresApproval || step.requiresApproval === true) {
        if (!taskId) {
          taskId = await deps.ensureApprovalTask({
            userId: automation.user_id,
            automationId: automation.id,
            automationName: automation.name,
            idempotencyKey,
            command: `Scheduled automation "${automation.name}": ${title}`,
          });
        }
        const deviceTool = buildDeviceApprovalTool(validated.actionType);
        const approval = await deps.createApprovalRecord({
          userId: automation.user_id,
          taskId,
          taskStepId: null,
          tool: deviceTool,
          connectedAccountId: null,
          title: `${automation.name}: ${title}`,
          description: `Scheduled device action "${validated.actionType}" requires explicit approval before queueing.`,
          payload: {
            automationId: automation.id,
            stepKey,
            actionType: validated.actionType,
            parameters: validated.parameters,
            deviceId: step.deviceId ?? null,
          },
        });
        pendingApprovalId = approval.approvalId;
        providersUsed.add('device_companion');
        toolsUsed.add(deviceTool.id);
        const summary = `Paused: device action "${validated.actionType}" requires explicit user approval.`;
        upsertStep({
          stepKey,
          index: i,
          kind: 'device',
          actionType: validated.actionType,
          provider: 'device_companion',
          title,
          status: 'waiting_approval',
          summary,
          approvalId: approval.approvalId,
          completedAt: nowFn().toISOString(),
        });
        await checkpoint('waiting_approval', summary, null, false);
        return {
          runId,
          status: 'waiting_approval',
          shouldRetry: false,
          summary,
          errorMessage: null,
          missingProvider: null,
          pendingApprovalId,
          taskId,
          toolsUsed: Array.from(toolsUsed),
          providersUsed: Array.from(providersUsed),
          completedSteps,
          queuedDeviceActionCount,
          skippedReplayedSteps,
        };
      }

      const device = await deps.getDeviceForUser(
        automation.user_id,
        typeof step.deviceId === 'string' ? step.deviceId : undefined,
        validated.actionType,
      );
      try {
        assertDeviceCanExecute(device, automation.user_id, validated.actionType, nowFn().getTime());
      } catch (err) {
        const msg = err instanceof AgentXError ? err.message : 'Authorized device is unavailable.';
        const code = err instanceof AgentXError ? err.code : 'DEVICE_UNAVAILABLE';
        upsertStep({
          stepKey,
          index: i,
          kind: 'device',
          actionType: validated.actionType,
          provider: 'device_companion',
          title,
          status: 'device_unavailable',
          summary: msg,
          errorCode: code,
          completedAt: nowFn().toISOString(),
        });
        await checkpoint('running', msg, msg, false);
        continue;
      }

      const queued = await deps.queueDeviceAction({
        userId: automation.user_id,
        deviceId: device!.id,
        taskId,
        approvalId: null,
        actionType: validated.actionType,
        parameters: validated.parameters,
        requiresApproval: false,
        expiresAt: validated.expiresAt,
        status: 'waiting_for_device',
      });
      queuedDeviceActionCount++;
      providersUsed.add('device_companion');
      toolsUsed.add(`device.${validated.actionType}`);
      upsertStep({
        stepKey,
        index: i,
        kind: 'device',
        actionType: validated.actionType,
        provider: 'device_companion',
        title,
        status: 'waiting_for_device',
        summary: `Queued "${validated.actionType}" for device "${device!.device_name}" (awaiting device acknowledgement; not yet executed).`,
        deviceActionId: queued.id,
        completedAt: nowFn().toISOString(),
      });
      await checkpoint('running', `Queued device action "${validated.actionType}".`, null, false);
      continue;
    }

    // 4. TOOL_REGISTRY step validation.
    const toolId = typeof step.toolId === 'string' ? step.toolId.trim() : '';
    const toolDef = toolId ? getToolDefinition(toolId) : undefined;
    if (!toolDef) {
      upsertStep({
        stepKey,
        index: i,
        kind: toolId ? 'tool' : 'unknown',
        toolId: toolId || undefined,
        provider: step.provider,
        title,
        status: 'unsupported',
        summary: `Action "${toolId || '(missing toolId)'}" is not a registered TOOL_REGISTRY operation and was not executed.`,
        errorCode: 'UNSUPPORTED_ACTION',
        completedAt: nowFn().toISOString(),
      });
      await checkpoint('running', `Unsupported step "${title}".`, 'UNSUPPORTED_ACTION', false);
      continue;
    }

    const stepArgs =
      step.args && typeof step.args === 'object' && !Array.isArray(step.args)
        ? step.args
        : step.parameters && typeof step.parameters === 'object' && !Array.isArray(step.parameters)
          ? step.parameters
          : {};

    // Special safe non-side-effect link validator (never claims it opened the site).
    if (toolDef.id === 'browser.openWebsite') {
      const check = isSafePublicUrl(String(stepArgs.target ?? stepArgs.url ?? ''));
      if (!check.ok || !check.url) {
        upsertStep({
          stepKey,
          index: i,
          kind: 'tool',
          toolId: toolDef.id,
          provider: toolDef.provider,
          title,
          status: 'denied',
          summary: check.reason ?? 'Destination rejected by URL security policy.',
          errorCode: 'PERMISSION_DENIED',
          completedAt: nowFn().toISOString(),
        });
      } else {
        providersUsed.add(toolDef.provider);
        toolsUsed.add(toolDef.id);
        upsertStep({
          stepKey,
          index: i,
          kind: 'tool',
          toolId: toolDef.id,
          provider: toolDef.provider,
          title,
          status: 'action_ready',
          summary: `Validated link ${check.url} is ready for user click (not opened automatically).`,
          resultExcerpt: JSON.stringify({ url: check.url, domain: check.domain, openedInBrowser: false }),
          completedAt: nowFn().toISOString(),
        });
      }
      await checkpoint('running', `Processed "${toolDef.id}".`, null, false);
      continue;
    }

    // 5. Resolve connected account strictly scoped to user_id.
    const needsAccount = !INTERNAL_PROVIDERS.has(toolDef.provider);
    let account: ConnectedAccountLite | null = null;
    if (needsAccount) {
      account = await deps.getConnectedAccount(automation.user_id, toolDef.provider);
      if (!account || account.status !== 'connected') {
        const msg = `Required integration "${toolDef.provider}" is disconnected or expired.`;
        upsertStep({
          stepKey,
          index: i,
          kind: 'tool',
          toolId: toolDef.id,
          provider: toolDef.provider,
          title,
          status: 'waiting_connection',
          summary: msg,
          errorCode: 'CREDENTIAL_UNAVAILABLE',
          requiresReconnect: true,
          completedAt: nowFn().toISOString(),
        });
        await checkpoint('waiting_connection', msg, msg, true);
        return {
          runId,
          status: 'waiting_connection',
          shouldRetry: false,
          summary: msg,
          errorMessage: msg,
          missingProvider: toolDef.provider,
          pendingApprovalId,
          taskId,
          toolsUsed: Array.from(toolsUsed),
          providersUsed: Array.from(providersUsed),
          completedSteps,
          queuedDeviceActionCount,
          skippedReplayedSteps,
        };
      }
    }

    // 6. Permission & formal approval enforcement.
    const perm = await deps.evaluatePermission(
      automation.user_id,
      toolDef,
      account?.id ?? null,
      stepArgs,
      { requireFreshApproval: step.requiresApproval === true },
    );

    if (perm.outcome === 'deny') {
      upsertStep({
        stepKey,
        index: i,
        kind: 'tool',
        toolId: toolDef.id,
        provider: toolDef.provider,
        title,
        status: 'denied',
        summary: perm.reason,
        errorCode: 'PERMISSION_DENIED',
        completedAt: nowFn().toISOString(),
      });
      await checkpoint('running', perm.reason, 'PERMISSION_DENIED', false);
      continue;
    }

    const mustPauseForApproval =
      perm.outcome === 'require_approval' ||
      toolDef.riskLevel >= 3 ||
      toolDef.requiresApprovalByDefault ||
      toolDef.actionType !== 'read' ||
      step.requiresApproval === true;

    if (mustPauseForApproval) {
      if (!taskId) {
        taskId = await deps.ensureApprovalTask({
          userId: automation.user_id,
          automationId: automation.id,
          automationName: automation.name,
          idempotencyKey,
          command: `Scheduled automation "${automation.name}": ${title}`,
        });
      }
      const approval = await deps.createApprovalRecord({
        userId: automation.user_id,
        taskId,
        taskStepId: null,
        tool: toolDef,
        connectedAccountId: account?.id ?? null,
        title: `${automation.name}: ${title}`,
        description: `Scheduled action "${toolDef.id}" requires explicit human approval before executing.`,
        payload: {
          automationId: automation.id,
          idempotencyKey,
          stepKey,
          toolId: toolDef.id,
          args: stepArgs,
        },
      });
      pendingApprovalId = approval.approvalId;
      providersUsed.add(toolDef.provider);
      toolsUsed.add(toolDef.id);
      const summary = `Paused: step "${title}" (${toolDef.id}) requires explicit human approval. No external side effect occurred.`;
      upsertStep({
        stepKey,
        index: i,
        kind: 'tool',
        toolId: toolDef.id,
        provider: toolDef.provider,
        title,
        status: 'waiting_approval',
        summary,
        approvalId: approval.approvalId,
        completedAt: nowFn().toISOString(),
      });
      await checkpoint('waiting_approval', summary, null, false);
      return {
        runId,
        status: 'waiting_approval',
        shouldRetry: false,
        summary,
        errorMessage: null,
        missingProvider: null,
        pendingApprovalId,
        taskId,
        toolsUsed: Array.from(toolsUsed),
        providersUsed: Array.from(providersUsed),
        completedSteps,
        queuedDeviceActionCount,
        skippedReplayedSteps,
      };
    }

    // 7. Execute authorized read-only operation via trusted executeTool().
    try {
      const output = await deps.executeTool(
        automation.user_id,
        toolDef.id,
        stepArgs,
        account,
        { correlationId },
      );
      providersUsed.add(toolDef.provider);
      toolsUsed.add(toolDef.id);
      upsertStep({
        stepKey,
        index: i,
        kind: 'tool',
        toolId: toolDef.id,
        provider: toolDef.provider,
        title,
        status: 'completed',
        summary: `Executed read-only step "${toolDef.id}" successfully.`,
        resultExcerpt: summarizeResult(output),
        completedAt: nowFn().toISOString(),
      });
      await checkpoint('running', `Completed "${toolDef.id}".`, null, false);
    } catch (err) {
      const info = classifyProviderFailure(toolDef.provider, err);
      if (info.requiresReconnect) {
        const msg = `Credentials for "${toolDef.provider}" expired or were revoked. Reconnect to resume.`;
        upsertStep({
          stepKey,
          index: i,
          kind: 'tool',
          toolId: toolDef.id,
          provider: toolDef.provider,
          title,
          status: 'waiting_connection',
          summary: msg,
          errorCode: info.category,
          requiresReconnect: true,
          completedAt: nowFn().toISOString(),
        });
        await checkpoint('waiting_connection', msg, msg, true);
        return {
          runId,
          status: 'waiting_connection',
          shouldRetry: false,
          summary: msg,
          errorMessage: msg,
          missingProvider: toolDef.provider,
          pendingApprovalId,
          taskId,
          toolsUsed: Array.from(toolsUsed),
          providersUsed: Array.from(providersUsed),
          completedSteps,
          queuedDeviceActionCount,
          skippedReplayedSteps,
        };
      }

      if (info.retryable) {
        // Persist already-completed steps and ask worker to retry safely with backoff.
        upsertStep({
          stepKey,
          index: i,
          kind: 'tool',
          toolId: toolDef.id,
          provider: toolDef.provider,
          title,
          status: 'failed',
          summary: `Transient failure on "${toolDef.id}": ${info.safeMessage}`,
          errorCode: info.category,
          requiresReconnect: false,
          completedAt: nowFn().toISOString(),
        });
        await checkpoint('running', `Retrying after transient failure on "${toolDef.id}".`, info.safeMessage, false);
        return {
          runId,
          status: 'failed',
          shouldRetry: true,
          summary: `Transient failure on "${toolDef.id}". Completed prior steps were preserved.`,
          errorMessage: info.safeMessage,
          missingProvider: null,
          pendingApprovalId,
          taskId,
          toolsUsed: Array.from(toolsUsed),
          providersUsed: Array.from(providersUsed),
          completedSteps,
          queuedDeviceActionCount,
          skippedReplayedSteps,
        };
      }

      upsertStep({
        stepKey,
        index: i,
        kind: 'tool',
        toolId: toolDef.id,
        provider: toolDef.provider,
        title,
        status: 'failed',
        summary: `Step "${toolDef.id}" failed: ${info.safeMessage}`,
        errorCode: info.category,
        requiresReconnect: false,
        completedAt: nowFn().toISOString(),
      });
      await checkpoint('running', `Step "${toolDef.id}" failed.`, info.safeMessage, false);
    }
  }

  // Final honest status rollup across all persisted steps.
  const doneCount = completedSteps.filter((s) => s.status === 'completed').length;
  const queuedCount = completedSteps.filter((s) => s.status === 'waiting_for_device').length;
  const readyCount = completedSteps.filter((s) => s.status === 'action_ready').length;
  const problemCount = completedSteps.filter((s) =>
    ['failed', 'unsupported', 'denied', 'device_unavailable'].includes(s.status),
  ).length;

  let finalStatus: 'completed' | 'partially_completed' | 'failed';
  if (doneCount === rawPlan.length && problemCount === 0 && queuedCount === 0 && readyCount === 0) {
    finalStatus = 'completed';
  } else if (doneCount === 0 && queuedCount === 0 && readyCount === 0 && problemCount > 0) {
    finalStatus = 'failed';
  } else {
    finalStatus = 'partially_completed';
  }

  const parts: string[] = [];
  if (doneCount > 0) parts.push(`executed ${doneCount} read-only step(s)`);
  if (queuedCount > 0) parts.push(`queued ${queuedCount} device action(s) awaiting device acknowledgement`);
  if (readyCount > 0) parts.push(`validated ${readyCount} link(s) ready for click`);
  if (problemCount > 0) parts.push(`${problemCount} step(s) could not run (failed/unsupported/denied/unavailable)`);
  if (skippedReplayedSteps > 0) parts.push(`skipped ${skippedReplayedSteps} already-completed step(s)`);
  const summary = parts.length > 0
    ? `Automation ${finalStatus.replace('_', ' ')}: ${parts.join('; ')}.`
    : 'Automation finished with no executable steps.';
  const errorMessage = problemCount > 0
    ? completedSteps
        .filter((s) => ['failed', 'unsupported', 'denied', 'device_unavailable'].includes(s.status))
        .map((s) => `${s.title}: ${s.errorCode ?? s.status}`)
        .join('; ')
        .slice(0, 400)
    : null;

  await checkpoint(finalStatus, summary, errorMessage, true);
  return {
    runId,
    status: finalStatus,
    shouldRetry: false,
    summary,
    errorMessage,
    missingProvider: null,
    pendingApprovalId,
    taskId,
    toolsUsed: Array.from(toolsUsed),
    providersUsed: Array.from(providersUsed),
    completedSteps,
    queuedDeviceActionCount,
    skippedReplayedSteps,
  };
}
