/**
 * Regression tests for the genuine background automation execution engine
 * (`_shared/automationExecutor.ts`). Uses isolated mocks — zero real network
 * calls, emails, calendar events, or device actions.
 */

import {
  type AutomationExecutionDeps,
  type ConnectedAccountLite,
  executeAutomationPlan,
  type ExistingRunSnapshot,
  type PersistedAutomationStep,
} from './automationExecutor.ts';
import type { DeviceRecord } from './intelligence/deviceCompanion.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}
function assertEqual<T>(actual: T, expected: T, msg: string): void {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${msg} (expected=${JSON.stringify(expected)}, actual=${JSON.stringify(actual)})`);
  }
}

const USER_A = 'user-a-0001';
const USER_B = 'user-b-0002';

function makeHarness(overrides?: Partial<AutomationExecutionDeps>) {
  const executedTools: Array<{ userId: string; toolId: string; args: Record<string, unknown> }> = [];
  const approvals: Array<{ userId: string; taskId: string; toolId: string; payload: Record<string, unknown> }> = [];
  const queuedDeviceActions: Array<{ userId: string; deviceId: string; actionType: string; status: string }> = [];
  const persistedRuns: Array<{ status: string; completedSteps: PersistedAutomationStep[]; summary: string }> = [];
  let approvalCounter = 0;
  let deviceActionCounter = 0;
  let taskCounter = 0;
  let lastRunId = 'run-1';

  const accounts = new Map<string, ConnectedAccountLite>([
    [`${USER_A}:gmail`, { id: 'acc-gmail-a', provider: 'gmail', account_label: 'Work', account_identity: 'a@example.com', is_default: true, status: 'connected', granted_scopes: [] }],
    [`${USER_A}:google_calendar`, { id: 'acc-cal-a', provider: 'google_calendar', account_label: 'Cal', account_identity: 'a@example.com', is_default: true, status: 'connected', granted_scopes: [] }],
  ]);

  const devices = new Map<string, DeviceRecord>([
    ['dev-laptop-a', {
      id: 'dev-laptop-a',
      user_id: USER_A,
      device_name: 'Jashwanth Laptop',
      platform: 'desktop_windows',
      capabilities: ['open_application', 'close_application', 'start_timer', 'open_website'],
      status: 'active',
      last_active_at: new Date().toISOString(),
    }],
    ['dev-offline-a', {
      id: 'dev-offline-a',
      user_id: USER_A,
      device_name: 'Old PC',
      platform: 'desktop_windows',
      capabilities: ['open_application'],
      status: 'active',
      last_active_at: new Date(Date.now() - 60 * 60_000).toISOString(),
    }],
    ['dev-other-b', {
      id: 'dev-other-b',
      user_id: USER_B,
      device_name: 'User B Laptop',
      platform: 'desktop_windows',
      capabilities: ['open_application'],
      status: 'active',
      last_active_at: new Date().toISOString(),
    }],
  ]);

  const deps: AutomationExecutionDeps = {
    getConnectedAccount: (userId, provider) => Promise.resolve(accounts.get(`${userId}:${provider}`) ?? null),
    evaluatePermission: (_userId, tool, _accId, _args, opts) => {
      if (tool.riskLevel >= 3 || tool.requiresApprovalByDefault || opts?.requireFreshApproval) {
        return Promise.resolve({ outcome: 'require_approval', reason: 'Formal approval required.' });
      }
      return Promise.resolve({ outcome: 'allow', reason: 'Allowed read-only.' });
    },
    ensureApprovalTask: () => Promise.resolve(`task-${++taskCounter}`),
    createApprovalRecord: (p) => {
      const approvalId = `appr-${++approvalCounter}`;
      approvals.push({ userId: p.userId, taskId: p.taskId, toolId: p.tool.id, payload: p.payload });
      return Promise.resolve({ approvalId, payloadHash: `hash-${approvalCounter}` });
    },
    executeTool: (userId, toolId, args) => {
      executedTools.push({ userId, toolId, args });
      return Promise.resolve({ ok: true, toolId, count: 2 });
    },
    getDeviceForUser: (_userId, deviceId) => Promise.resolve(deviceId ? devices.get(deviceId) ?? null : devices.get('dev-laptop-a') ?? null),
    queueDeviceAction: (p) => {
      const id = `devact-${++deviceActionCounter}`;
      queuedDeviceActions.push({ userId: p.userId, deviceId: p.deviceId, actionType: p.actionType, status: p.status });
      return Promise.resolve({ id });
    },
    persistRunProgress: (p) => {
      persistedRuns.push({
        status: p.status,
        completedSteps: JSON.parse(JSON.stringify(p.completedSteps)),
        summary: p.resultSummary,
      });
      return Promise.resolve({ id: lastRunId });
    },
    isCancelledOrManuallyPaused: () => Promise.resolve(false),
    ...overrides,
  };

  return { deps, executedTools, approvals, queuedDeviceActions, persistedRuns, accounts, devices, setRunId: (id: string) => { lastRunId = id; } };
}

Deno.test('Executes authorized read-only operations and persists execution evidence', async () => {
  const h = makeHarness();
  const res = await executeAutomationPlan({
    jobId: 'job-1',
    automation: {
      id: 'auto-1',
      user_id: USER_A,
      name: 'Morning Briefing',
      action_plan: [
        { stepId: 's1', toolId: 'gmail.search', args: { query: 'is:unread' }, title: 'Check unread mail' },
        { stepId: 's2', toolId: 'calendar.listEvents', args: { maxResults: 5 }, title: 'List today events' },
      ],
    },
    idempotencyKey: 'sched:auto-1:2026-12-30T02:30:00.000Z',
    attempts: 1,
    deps: h.deps,
  });

  assertEqual(res.status, 'completed', 'all read steps completed');
  assertEqual(res.shouldRetry, false, 'no retry');
  assertEqual(h.executedTools.length, 2, 'executed both read tools');
  assertEqual(res.completedSteps.length, 2, 'persisted both steps');
  assert(res.toolsUsed.includes('gmail.search'), 'tracked gmail.search');
  assert(res.providersUsed.includes('google_calendar'), 'tracked google_calendar');
  assert(Boolean(res.completedSteps[0].resultExcerpt), 'persisted sanitized result excerpt');
});

Deno.test('Never silently sends emails or creates calendar events; creates formal approval and pauses', async () => {
  const h = makeHarness();
  const res = await executeAutomationPlan({
    jobId: 'job-2',
    automation: {
      id: 'auto-2',
      user_id: USER_A,
      name: 'Send Report',
      action_plan: [
        { stepId: 's1', toolId: 'gmail.search', args: { query: 'report' }, title: 'Fetch report' },
        // NOTE: requiresApproval intentionally OMITTED to verify TOOL_REGISTRY enforcement!
        { stepId: 's2', toolId: 'gmail.send', args: { to: 'team@example.com', subject: 'Hi', body: 'Hello' }, title: 'Send email' },
        { stepId: 's3', toolId: 'calendar.listEvents', args: {}, title: 'Should not run yet' },
      ],
    },
    idempotencyKey: 'sched:auto-2:2026-12-30T02:30:00.000Z',
    attempts: 1,
    deps: h.deps,
  });

  assertEqual(res.status, 'waiting_approval', 'paused for formal approval');
  assertEqual(h.executedTools.length, 1, 'only read step ran; gmail.send and s3 did NOT run');
  assertEqual(h.executedTools[0].toolId, 'gmail.search', 'only gmail.search ran');
  assertEqual(h.approvals.length, 1, 'created exactly 1 formal approval');
  assertEqual(h.approvals[0].toolId, 'gmail.send', 'approval bound to gmail.send');
  assertEqual(h.approvals[0].userId, USER_A, 'approval bound to owner user');
  assert(Boolean(res.pendingApprovalId), 'pendingApprovalId returned');
  assert(Boolean(res.taskId), 'taskId created for Approval Centre');

  // Re-running with persisted waiting_approval snapshot MUST NOT duplicate approval
  const replay = await executeAutomationPlan({
    jobId: 'job-2',
    automation: {
      id: 'auto-2',
      user_id: USER_A,
      name: 'Send Report',
      action_plan: [
        { stepId: 's1', toolId: 'gmail.search', args: { query: 'report' }, title: 'Fetch report' },
        { stepId: 's2', toolId: 'gmail.send', args: { to: 'team@example.com', subject: 'Hi', body: 'Hello' }, title: 'Send email' },
      ],
    },
    idempotencyKey: 'sched:auto-2:2026-12-30T02:30:00.000Z',
    attempts: 2,
    existingRun: {
      id: 'run-1',
      task_id: res.taskId,
      pending_approval_id: res.pendingApprovalId,
      completed_steps: res.completedSteps,
      tools_used: res.toolsUsed,
      providers_used: res.providersUsed,
    },
    deps: h.deps,
  });
  assertEqual(replay.status, 'waiting_approval', 'replay stays waiting_approval');
  assertEqual(h.approvals.length, 1, 'no duplicate approval created');
  assertEqual(h.executedTools.length, 1, 's1 NOT re-executed on replay');
});

Deno.test('Even remembered allow rules cannot silently run write_draft tools in background', async () => {
  const h = makeHarness({
    evaluatePermission: () => Promise.resolve({ outcome: 'allow', reason: 'Remembered rule.' }),
  });
  const res = await executeAutomationPlan({
    jobId: 'job-3',
    automation: {
      id: 'auto-3',
      user_id: USER_A,
      name: 'Draft Helper',
      action_plan: [{ stepId: 'd1', toolId: 'gmail.createDraft', args: { to: 'a@b.com', subject: 's', body: 'b' } }],
    },
    idempotencyKey: 'sched:auto-3:1',
    attempts: 1,
    deps: h.deps,
  });
  assertEqual(res.status, 'waiting_approval', 'write_draft requires formal approval in background');
  assertEqual(h.executedTools.length, 0, 'never executed silently');
  assertEqual(h.approvals.length, 1, 'approval created');
});

Deno.test('Worker crash recovery preserves completed steps and does NOT replay them on retry', async () => {
  let failCalOnce = true;
  const h = makeHarness({
    executeTool: (userId, toolId, args) => {
      h.executedTools.push({ userId, toolId, args });
      if (toolId === 'calendar.listEvents' && failCalOnce) {
        failCalOnce = false;
        return Promise.reject(new Error('HTTP_503_SERVICE_UNAVAILABLE'));
      }
      return Promise.resolve({ ok: true, toolId });
    },
  });

  // Attempt 1: s1 succeeds & persists; s2 hits transient 503
  const attempt1 = await executeAutomationPlan({
    jobId: 'job-4',
    automation: {
      id: 'auto-4',
      user_id: USER_A,
      name: 'Crash Recovery',
      action_plan: [
        { stepId: 's1', toolId: 'gmail.search', args: { query: 'exam' } },
        { stepId: 's2', toolId: 'calendar.listEvents', args: {} },
      ],
    },
    idempotencyKey: 'sched:auto-4:1',
    attempts: 1,
    deps: h.deps,
  });

  assertEqual(attempt1.shouldRetry, true, 'transient 503 triggers retry');
  assertEqual(h.executedTools.length, 2, 's1 and s2 attempted once');
  assertEqual(attempt1.completedSteps.find((s) => s.stepKey === 's1')?.status, 'completed', 's1 preserved as completed');

  // Attempt 2: recovers from persisted snapshot — MUST skip s1!
  const snapshot: ExistingRunSnapshot = {
    id: 'run-1',
    completed_steps: attempt1.completedSteps,
    tools_used: attempt1.toolsUsed,
    providers_used: attempt1.providersUsed,
  };
  const attempt2 = await executeAutomationPlan({
    jobId: 'job-4',
    automation: {
      id: 'auto-4',
      user_id: USER_A,
      name: 'Crash Recovery',
      action_plan: [
        { stepId: 's1', toolId: 'gmail.search', args: { query: 'exam' } },
        { stepId: 's2', toolId: 'calendar.listEvents', args: {} },
      ],
    },
    idempotencyKey: 'sched:auto-4:1',
    attempts: 2,
    existingRun: snapshot,
    deps: h.deps,
  });

  assertEqual(attempt2.status, 'completed', 'retry completes full automation');
  assertEqual(attempt2.skippedReplayedSteps, 1, 'skipped already-completed s1');
  assertEqual(h.executedTools.length, 3, 's1 ran ONCE total, s2 retried once');
});

Deno.test('Mid-run cancellation stops before executing remaining steps', async () => {
  let checks = 0;
  const h = makeHarness({
    isCancelledOrManuallyPaused: () => {
      checks++;
      return Promise.resolve(checks >= 2); // cancel after step 1 finishes
    },
  });

  const res = await executeAutomationPlan({
    jobId: 'job-5',
    automation: {
      id: 'auto-5',
      user_id: USER_A,
      name: 'Cancellable',
      action_plan: [
        { stepId: 's1', toolId: 'gmail.search', args: { query: 'a' } },
        { stepId: 's2', toolId: 'calendar.listEvents', args: {} },
      ],
    },
    idempotencyKey: 'sched:auto-5:1',
    attempts: 1,
    deps: h.deps,
  });

  assertEqual(res.status, 'cancelled', 'stopped cleanly on cancellation');
  assertEqual(h.executedTools.length, 1, 'step 2 never ran');
});

Deno.test('Credential expiration (invalid_grant) pauses with waiting_connection', async () => {
  const h = makeHarness({
    executeTool: () => Promise.reject(new Error('OAUTH_INVALID_GRANT: Token has been expired or revoked.')),
  });

  const res = await executeAutomationPlan({
    jobId: 'job-6',
    automation: {
      id: 'auto-6',
      user_id: USER_A,
      name: 'Expired OAuth',
      action_plan: [{ stepId: 's1', toolId: 'gmail.search', args: { query: 'inbox' } }],
    },
    idempotencyKey: 'sched:auto-6:1',
    attempts: 1,
    deps: h.deps,
  });

  assertEqual(res.status, 'waiting_connection', 'pauses for reconnection');
  assertEqual(res.missingProvider, 'gmail', 'identifies expired provider');
  assertEqual(res.shouldRetry, false, 'does not retry expired OAuth blindly');
});

Deno.test('Desktop companion queuing, unavailability, cross-user isolation, and sensitive device approval', async () => {
  const h = makeHarness();

  // Online authorized device -> queues waiting_for_device (NOT fake completed!)
  const queued = await executeAutomationPlan({
    jobId: 'job-7',
    automation: {
      id: 'auto-7',
      user_id: USER_A,
      name: 'Start Study Mode',
      action_plan: [
        { stepId: 'd1', actionType: 'open_application', parameters: { application: 'vscode' }, deviceId: 'dev-laptop-a', title: 'Open VS Code' },
        { stepId: 'd2', actionType: 'start_timer', parameters: { minutes: 25 }, deviceId: 'dev-laptop-a', title: 'Focus Timer' },
      ],
    },
    idempotencyKey: 'sched:auto-7:1',
    attempts: 1,
    deps: h.deps,
  });
  assertEqual(queued.status, 'partially_completed', 'device queued != executed');
  assertEqual(queued.queuedDeviceActionCount, 2, 'queued 2 actions');
  assertEqual(h.queuedDeviceActions[0].status, 'waiting_for_device', 'waits for device ack');
  assert(queued.summary.includes('awaiting device acknowledgement'), 'honest summary');

  // Offline device & cross-user device -> rejected honestly
  const unavailable = await executeAutomationPlan({
    jobId: 'job-8',
    automation: {
      id: 'auto-8',
      user_id: USER_A,
      name: 'Bad Devices',
      action_plan: [
        { stepId: 'off', actionType: 'open_application', parameters: { application: 'vscode' }, deviceId: 'dev-offline-a' },
        { stepId: 'xusr', actionType: 'open_application', parameters: { application: 'vscode' }, deviceId: 'dev-other-b' },
      ],
    },
    idempotencyKey: 'sched:auto-8:1',
    attempts: 1,
    deps: h.deps,
  });
  assertEqual(unavailable.status, 'failed', 'both devices unavailable');
  assertEqual(h.queuedDeviceActions.length, 2, 'no new device actions queued for offline/other-user');
  assertEqual(unavailable.completedSteps[0].errorCode, 'DEVICE_OFFLINE', 'offline flagged');
  assertEqual(unavailable.completedSteps[1].errorCode, 'PERMISSION_DENIED', 'cross-user blocked');

  // Sensitive device action close_application -> requires formal approval
  const closeRes = await executeAutomationPlan({
    jobId: 'job-9',
    automation: {
      id: 'auto-9',
      user_id: USER_A,
      name: 'Close App',
      action_plan: [
        { stepId: 'c1', actionType: 'close_application', parameters: { application: 'chrome' }, deviceId: 'dev-laptop-a' },
      ],
    },
    idempotencyKey: 'sched:auto-9:1',
    attempts: 1,
    deps: h.deps,
  });
  assertEqual(closeRes.status, 'waiting_approval', 'close_application requires approval');
  assertEqual(h.queuedDeviceActions.length, 2, 'close_application was NOT queued silently');
});

Deno.test('Blocks arbitrary shell commands, unregistered tools, denied permissions, and unsafe URLs', async () => {
  const h = makeHarness({
    evaluatePermission: () => Promise.resolve({ outcome: 'deny', reason: 'Denied by user rule.' }),
  });

  const res = await executeAutomationPlan({
    jobId: 'job-10',
    automation: {
      id: 'auto-10',
      user_id: USER_A,
      name: 'Security Gate',
      action_plan: [
        { stepId: 'u1', toolId: 'shell.exec', args: { cmd: 'rm -rf /' }, title: 'Shell attempt' },
        { stepId: 'u2', actionType: 'open_application', parameters: { application: 'powershell.exe' }, deviceId: 'dev-laptop-a' },
        { stepId: 'u3', toolId: 'browser.openWebsite', args: { target: 'http://127.0.0.1:8080/admin' } },
        { stepId: 'u4', toolId: 'gmail.search', args: { query: 'secret' } },
      ],
    },
    idempotencyKey: 'sched:auto-10:1',
    attempts: 1,
    deps: h.deps,
  });

  assertEqual(res.status, 'failed', 'all blocked steps fail honestly');
  assertEqual(h.executedTools.length, 0, 'zero tools executed');
  assertEqual(h.queuedDeviceActions.length, 0, 'zero device actions queued');
  assertEqual(res.completedSteps[0].status, 'unsupported', 'unregistered shell tool blocked');
  assertEqual(res.completedSteps[1].status, 'denied', 'powershell blocked');
  assertEqual(res.completedSteps[2].status, 'denied', 'loopback URL blocked');
  assertEqual(res.completedSteps[3].status, 'denied', 'remembered deny respected');
});

Deno.test('Empty action plan completes cleanly and safe browser URL returns action_ready', async () => {
  const h = makeHarness();

  const empty = await executeAutomationPlan({
    jobId: 'job-11',
    automation: { id: 'auto-11', user_id: USER_A, name: 'No-Op', action_plan: [] },
    idempotencyKey: 'sched:auto-11:1',
    attempts: 1,
    deps: h.deps,
  });
  assertEqual(empty.status, 'completed', 'empty plan completes');

  const safeLink = await executeAutomationPlan({
    jobId: 'job-12',
    automation: {
      id: 'auto-12',
      user_id: USER_A,
      name: 'Open Docs',
      action_plan: [{ stepId: 'b1', toolId: 'browser.openWebsite', args: { target: 'https://developer.mozilla.org/' } }],
    },
    idempotencyKey: 'sched:auto-12:1',
    attempts: 1,
    deps: h.deps,
  });
  assertEqual(safeLink.status, 'partially_completed', 'link ready != opened');
  assertEqual(safeLink.completedSteps[0].status, 'action_ready', 'marked action_ready honestly');
});

Deno.test('Cross-user isolation: User B cannot use User A connected accounts', async () => {
  const h = makeHarness();
  const res = await executeAutomationPlan({
    jobId: 'job-13',
    automation: {
      id: 'auto-13',
      user_id: USER_B,
      name: 'User B Gmail Check',
      action_plan: [{ stepId: 's1', toolId: 'gmail.search', args: { query: 'inbox' } }],
    },
    idempotencyKey: 'sched:auto-13:1',
    attempts: 1,
    deps: h.deps,
  });
  assertEqual(res.status, 'waiting_connection', 'User B has no connected Gmail');
  assertEqual(h.executedTools.length, 0, 'User A account was never accessed');
});
