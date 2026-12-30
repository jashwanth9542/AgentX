/**
 * Phase 5: Multi-step DAG task planning & resumable execution engine.
 *
 * Guarantees:
 * - Validates DAG dependencies (no missing refs, no cycles, max 12 steps).
 * - Executes independent read-only steps in parallel per topological wave.
 * - Executes dependent steps strictly in order after prerequisites succeed.
 * - Stops dependent steps immediately if a prerequisite fails (preserving completed work).
 * - Pauses cleanly at approval (`waiting_for_approval`) or device (`waiting_for_device`) boundaries.
 * - Never retries already-completed write operations.
 * - Supports bounded read retries, cancellation, expiry, and shared deadline.
 */

import { AgentXError } from './errors.ts';

export type PlanStatus =
  | 'planning'
  | 'queued'
  | 'running'
  | 'waiting_for_approval'
  | 'waiting_for_credentials'
  | 'waiting_for_device'
  | 'completed'
  | 'partially_completed'
  | 'failed'
  | 'cancelled'
  | 'expired';

export type PlanStepStatus =
  | 'pending'
  | 'running'
  | 'waiting_for_approval'
  | 'waiting_for_device'
  | 'completed'
  | 'failed'
  | 'skipped'
  | 'cancelled';

export interface PlanStep {
  stepId: string;
  action: string;
  description: string;
  provider: string;
  validatedParameters: Record<string, unknown>;
  dependsOn: string[];
  status: PlanStepStatus;
  readOnly: boolean;
  requiresApproval: boolean;
  executionLocation: 'backend' | 'device_companion';
  retryPolicy: { maxRetries: number; backoffMs: number };
  timeoutMs: number;
  result: Record<string, unknown> | null;
  error: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface ExecutionPlan {
  planId: string;
  taskId: string;
  userId: string;
  originalCommand: string;
  goal: string;
  status: PlanStatus;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  currentStep: string | null;
  totalSteps: number;
  steps: PlanStep[];
  dependencies: Record<string, string[]>;
  executionLocation: 'backend' | 'device_companion' | 'hybrid';
  approvalRequirements: string[];
  estimatedDurationMs: number;
  executionResults: Record<string, Record<string, unknown>>;
  failureReason: string | null;
}

export type StepRunnerOutcome =
  | { kind: 'completed'; result: Record<string, unknown> }
  | { kind: 'waiting_for_approval'; approvalId: string; result?: Record<string, unknown> }
  | { kind: 'waiting_for_device'; deviceActionId: string; result?: Record<string, unknown> }
  | { kind: 'failed'; error: string; retryable?: boolean };

const MAX_PLAN_STEPS = 12;

export function validatePlanGraph(steps: PlanStep[]): void {
  if (!Array.isArray(steps) || steps.length === 0) {
    throw new AgentXError('INVALID_INPUT', 'Execution plan must contain at least one step.');
  }
  if (steps.length > MAX_PLAN_STEPS) {
    throw new AgentXError('INVALID_INPUT', `Execution plan exceeds maximum of ${MAX_PLAN_STEPS} steps.`);
  }

  const ids = new Set<string>();
  for (const step of steps) {
    if (!step.stepId || ids.has(step.stepId)) {
      throw new AgentXError('INVALID_INPUT', `Duplicate or empty stepId "${step.stepId}".`);
    }
    ids.add(step.stepId);
  }

  for (const step of steps) {
    for (const dep of step.dependsOn) {
      if (dep === step.stepId) {
        throw new AgentXError('INVALID_INPUT', `Step "${step.stepId}" cannot depend on itself.`);
      }
      if (!ids.has(dep)) {
        throw new AgentXError('INVALID_INPUT', `Step "${step.stepId}" references unknown dependency "${dep}".`);
      }
    }
  }

  // Cycle detection (3-color DFS)
  const state = new Map<string, 0 | 1 | 2>();
  const byId = new Map(steps.map((s) => [s.stepId, s]));
  const visit = (id: string) => {
    const curr = state.get(id) ?? 0;
    if (curr === 1) {
      throw new AgentXError('INVALID_INPUT', `Circular dependency detected involving step "${id}".`);
    }
    if (curr === 2) return;
    state.set(id, 1);
    const node = byId.get(id)!;
    for (const dep of node.dependsOn) visit(dep);
    state.set(id, 2);
  };
  for (const id of ids) visit(id);
}

export function createExecutionPlan(input: {
  taskId: string;
  userId: string;
  originalCommand: string;
  goal: string;
  steps: Array<
    Omit<PlanStep, 'status' | 'result' | 'error' | 'startedAt' | 'completedAt' | 'retryPolicy' | 'timeoutMs'> & {
      retryPolicy?: { maxRetries: number; backoffMs: number };
      timeoutMs?: number;
    }
  >;
  ttlMinutes?: number;
}): ExecutionPlan {
  const nowIso = new Date().toISOString();
  const planSteps: PlanStep[] = input.steps.map((s) => ({
    ...s,
    status: 'pending',
    // Write actions NEVER get automatic retries.
    retryPolicy: s.readOnly ? (s.retryPolicy ?? { maxRetries: 1, backoffMs: 300 }) : { maxRetries: 0, backoffMs: 0 },
    timeoutMs: Math.min(Math.max(1_000, s.timeoutMs ?? 12_000), 30_000),
    result: null,
    error: null,
    startedAt: null,
    completedAt: null,
  }));

  validatePlanGraph(planSteps);

  const dependencies: Record<string, string[]> = {};
  const approvalRequirements: string[] = [];
  let hasDevice = false;
  let hasBackend = false;
  let estimatedDurationMs = 0;

  for (const s of planSteps) {
    dependencies[s.stepId] = [...s.dependsOn];
    if (s.requiresApproval) approvalRequirements.push(s.stepId);
    if (s.executionLocation === 'device_companion') hasDevice = true;
    else hasBackend = true;
    estimatedDurationMs += s.timeoutMs;
  }

  return {
    planId: crypto.randomUUID(),
    taskId: input.taskId,
    userId: input.userId,
    originalCommand: input.originalCommand.slice(0, 4000),
    goal: input.goal.slice(0, 500),
    status: 'queued',
    createdAt: nowIso,
    updatedAt: nowIso,
    expiresAt: new Date(Date.now() + (input.ttlMinutes ?? 30) * 60_000).toISOString(),
    currentStep: planSteps[0]?.stepId ?? null,
    totalSteps: planSteps.length,
    steps: planSteps,
    dependencies,
    executionLocation: hasDevice && hasBackend ? 'hybrid' : hasDevice ? 'device_companion' : 'backend',
    approvalRequirements,
    estimatedDurationMs: Math.min(estimatedDurationMs, 120_000),
    executionResults: {},
    failureReason: null,
  };
}

/**
 * Resumes / executes a validated ExecutionPlan deterministically without
 * re-executing already completed steps (especially write operations).
 */
export async function executePlan(
  plan: ExecutionPlan,
  runner: (step: PlanStep, completedResults: Record<string, Record<string, unknown>>) => Promise<StepRunnerOutcome>,
  options?: {
    deadlineMs?: number;
    isCancelled?: () => boolean;
    nowMs?: () => number;
    sleepImpl?: (ms: number) => Promise<void>;
  },
): Promise<ExecutionPlan> {
  const nowFn = options?.nowMs ?? Date.now;
  const sleep = options?.sleepImpl ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const deadlineMs = options?.deadlineMs ?? nowFn() + 45_000;

  validatePlanGraph(plan.steps);

  if (plan.status === 'cancelled') {
    return plan;
  }
  if (Date.parse(plan.expiresAt) <= nowFn()) {
    plan.status = 'expired';
    plan.failureReason = 'PLAN_EXPIRED';
    plan.updatedAt = new Date(nowFn()).toISOString();
    return plan;
  }

  plan.status = 'running';
  plan.updatedAt = new Date(nowFn()).toISOString();

  const runSingle = async (step: PlanStep): Promise<StepRunnerOutcome> => {
    // Idempotency guarantee: NEVER re-execute an already-completed step.
    if (step.status === 'completed') {
      return { kind: 'completed', result: step.result ?? {} };
    }
    step.status = 'running';
    step.startedAt = new Date(nowFn()).toISOString();
    plan.currentStep = step.stepId;

    const maxRetries = step.readOnly ? step.retryPolicy.maxRetries : 0;
    let lastOutcome: StepRunnerOutcome = { kind: 'failed', error: 'STEP_FAILED' };

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (options?.isCancelled?.()) {
        step.status = 'cancelled';
        return { kind: 'failed', error: 'TASK_CANCELLED', retryable: false };
      }
      if (nowFn() >= deadlineMs) {
        step.status = 'failed';
        step.error = 'DEADLINE_EXCEEDED';
        return { kind: 'failed', error: 'DEADLINE_EXCEEDED', retryable: false };
      }

      try {
        lastOutcome = await runner(step, plan.executionResults);
      } catch (err) {
        lastOutcome = {
          kind: 'failed',
          error: err instanceof Error ? err.message : 'STEP_ERROR',
          retryable: step.readOnly,
        };
      }

      if (lastOutcome.kind === 'failed' && attempt < maxRetries && lastOutcome.retryable !== false) {
        await sleep(step.retryPolicy.backoffMs);
        continue;
      }
      break;
    }

    if (lastOutcome.kind === 'completed') {
      step.status = 'completed';
      step.result = lastOutcome.result;
      step.completedAt = new Date(nowFn()).toISOString();
      plan.executionResults[step.stepId] = lastOutcome.result;
    } else if (lastOutcome.kind === 'waiting_for_approval') {
      step.status = 'waiting_for_approval';
      step.result = { approvalId: lastOutcome.approvalId, ...(lastOutcome.result ?? {}) };
    } else if (lastOutcome.kind === 'waiting_for_device') {
      step.status = 'waiting_for_device';
      step.result = { deviceActionId: lastOutcome.deviceActionId, ...(lastOutcome.result ?? {}) };
    } else {
      step.status = lastOutcome.error === 'TASK_CANCELLED' ? 'cancelled' : 'failed';
      step.error = lastOutcome.error;
      step.completedAt = new Date(nowFn()).toISOString();
    }
    return lastOutcome;
  };

  while (true) {
    if (options?.isCancelled?.()) {
      plan.status = 'cancelled';
      for (const s of plan.steps) {
        if (s.status === 'pending' || s.status === 'running') s.status = 'cancelled';
      }
      plan.updatedAt = new Date(nowFn()).toISOString();
      return plan;
    }

    // Skip steps whose dependencies failed or were skipped.
    const byId = new Map(plan.steps.map((s) => [s.stepId, s]));
    let skippedAny = false;
    for (const s of plan.steps) {
      if (s.status !== 'pending') continue;
      const blocked = s.dependsOn.some((dep) => {
        const d = byId.get(dep);
        return d && (d.status === 'failed' || d.status === 'skipped' || d.status === 'cancelled');
      });
      if (blocked) {
        s.status = 'skipped';
        s.error = 'PREREQUISITE_FAILED';
        s.completedAt = new Date(nowFn()).toISOString();
        skippedAny = true;
      }
    }
    if (skippedAny) continue;

    const ready = plan.steps.filter(
      (s) =>
        s.status === 'pending' &&
        s.dependsOn.every((dep) => byId.get(dep)?.status === 'completed'),
    );

    if (ready.length === 0) break;

    // Independent read-only steps can run in parallel; write/approval/device steps run sequentially.
    const allReadOnly = ready.every((s) => s.readOnly && !s.requiresApproval && s.executionLocation === 'backend');
    if (allReadOnly && ready.length > 1) {
      await Promise.allSettled(ready.map((s) => runSingle(s)));
    } else {
      const next = ready[0];
      const outcome = await runSingle(next);
      if (outcome.kind === 'waiting_for_approval') {
        plan.status = 'waiting_for_approval';
        plan.updatedAt = new Date(nowFn()).toISOString();
        return plan;
      }
      if (outcome.kind === 'waiting_for_device') {
        plan.status = 'waiting_for_device';
        plan.updatedAt = new Date(nowFn()).toISOString();
        return plan;
      }
    }
  }

  const completedCount = plan.steps.filter((s) => s.status === 'completed').length;
  const failedCount = plan.steps.filter((s) => s.status === 'failed').length;
  const skippedCount = plan.steps.filter((s) => s.status === 'skipped').length;
  const cancelledCount = plan.steps.filter((s) => s.status === 'cancelled').length;
  const waitingApproval = plan.steps.some((s) => s.status === 'waiting_for_approval');
  const waitingDevice = plan.steps.some((s) => s.status === 'waiting_for_device');

  if (waitingApproval) plan.status = 'waiting_for_approval';
  else if (waitingDevice) plan.status = 'waiting_for_device';
  else if (cancelledCount > 0 && completedCount === 0) plan.status = 'cancelled';
  else if (completedCount === plan.steps.length) plan.status = 'completed';
  else if (completedCount > 0 && (failedCount > 0 || skippedCount > 0)) {
    plan.status = 'partially_completed';
    plan.failureReason = 'Some dependent or sibling steps failed; completed results were preserved.';
  } else {
    plan.status = 'failed';
    plan.failureReason = plan.steps.find((s) => s.error)?.error ?? 'PLAN_FAILED';
  }

  plan.currentStep = null;
  plan.updatedAt = new Date(nowFn()).toISOString();
  return plan;
}
