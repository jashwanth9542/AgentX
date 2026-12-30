/**
 * Regression tests for AgentX background cron scheduling, timezone-aware
 * recurrence calculation, overdue duplicate-flood prevention, reminder CAS
 * deduplication, honest execution reporting, and Vault secret parity.
 */

import {
  buildScheduledJobIdempotencyKey,
  computeNextAutomationRunAt,
  computeNextCronDate,
  computeNextReminderDate,
  evaluateWorkerAutomationGate,
  findSensitiveActionStep,
  getLocalParts,
  safeTimezone,
  zonedWallTimeToUtc,
} from './scheduling.ts';
import { getToolDefinition } from './tools/registry.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

function assertEqual<T>(actual: T, expected: T, msg: string): void {
  if (actual !== expected) {
    throw new Error(
      `Assertion failed: ${msg} (expected=${JSON.stringify(expected)}, actual=${JSON.stringify(actual)})`,
    );
  }
}

Deno.test('safeTimezone keeps valid IANA zones and falls back to Asia/Kolkata', () => {
  assertEqual(safeTimezone('Asia/Kolkata'), 'Asia/Kolkata', 'valid IST');
  assertEqual(safeTimezone('America/New_York'), 'America/New_York', 'valid NY');
  assertEqual(safeTimezone('UTC'), 'UTC', 'valid UTC');
  assertEqual(safeTimezone('Invalid/Zone_XYZ'), 'Asia/Kolkata', 'invalid falls back');
  assertEqual(safeTimezone(''), 'Asia/Kolkata', 'empty falls back');
  assertEqual(safeTimezone(null), 'Asia/Kolkata', 'null falls back');
});

Deno.test('buildScheduledJobIdempotencyKey is bound strictly to due slot, not clock minute', () => {
  const k1 = buildScheduledJobIdempotencyKey('auto-123', '2026-12-30T02:30:00Z');
  const k2 = buildScheduledJobIdempotencyKey('auto-123', '2026-12-30T02:30:00.000Z');
  const k3 = buildScheduledJobIdempotencyKey('auto-123', '2026-12-30T02:30:00+00:00');
  const k4 = buildScheduledJobIdempotencyKey('auto-123', '2026-12-31T02:30:00.000Z');

  assertEqual(k1, 'sched:auto-123:2026-12-30T02:30:00.000Z', 'canonical slot key');
  assertEqual(k1, k2, 'identical across ms formatting');
  assertEqual(k1, k3, 'identical across offset formatting');
  assert(k1 !== k4, 'distinct due slots produce distinct keys');
});

Deno.test('zonedWallTimeToUtc handles Asia/Kolkata and America/New_York DST transitions', () => {
  // 08:00 IST == 02:30 UTC
  const ist = zonedWallTimeToUtc(2026, 12, 30, 8, 0, 'Asia/Kolkata');
  assertEqual(ist.toISOString(), '2026-12-30T02:30:00.000Z', '08:00 IST');

  // Winter in NY (EST = UTC-5): 09:00 EST == 14:00 UTC
  const est = zonedWallTimeToUtc(2026, 1, 15, 9, 0, 'America/New_York');
  assertEqual(est.toISOString(), '2026-01-15T14:00:00.000Z', '09:00 EST');

  // Summer in NY (EDT = UTC-4): 09:00 EDT == 13:00 UTC
  const edt = zonedWallTimeToUtc(2026, 7, 15, 9, 0, 'America/New_York');
  assertEqual(edt.toISOString(), '2026-07-15T13:00:00.000Z', '09:00 EDT');
});

Deno.test('computeNextAutomationRunAt handles daily before and after slot in user timezone', () => {
  const auto = {
    trigger_type: 'schedule',
    frequency: 'daily',
    execution_time: '08:00',
    timezone: 'Asia/Kolkata',
  };

  // Before 08:00 IST (02:00 UTC == 07:30 IST) -> same day 08:00 IST
  const before = computeNextAutomationRunAt(auto, new Date('2026-12-30T02:00:00.000Z'));
  assertEqual(before?.toISOString(), '2026-12-30T02:30:00.000Z', 'same day before slot');

  // Exactly at 08:00 IST (02:30 UTC) -> next day 08:00 IST (strictly > referenceNow)
  const atSlot = computeNextAutomationRunAt(auto, new Date('2026-12-30T02:30:00.000Z'));
  assertEqual(atSlot?.toISOString(), '2026-12-31T02:30:00.000Z', 'next day when at slot');

  // Overdue by 5 hours (07:30 UTC == 13:00 IST) -> next day 08:00 IST
  const overdue = computeNextAutomationRunAt(auto, new Date('2026-12-30T07:30:00.000Z'));
  assertEqual(overdue?.toISOString(), '2026-12-31T02:30:00.000Z', 'next day when overdue');
});

Deno.test('computeNextAutomationRunAt skips weekends for weekdays schedule', () => {
  // 2027-01-01 is a Friday
  const fridayAfterSlot = new Date('2027-01-01T04:00:00.000Z'); // 09:30 IST Fri
  const next = computeNextAutomationRunAt(
    {
      trigger_type: 'schedule',
      frequency: 'weekdays',
      execution_time: '08:00',
      timezone: 'Asia/Kolkata',
    },
    fridayAfterSlot,
  );
  // Next weekday is Monday 2027-01-04 08:00 IST == 02:30 UTC
  assertEqual(next?.toISOString(), '2027-01-04T02:30:00.000Z', 'Friday -> Monday');
  const lp = getLocalParts(next!, 'Asia/Kolkata');
  assertEqual(lp.weekday, 1, 'Monday weekday=1');
});

Deno.test('computeNextAutomationRunAt handles weekly, monthly clamping, hourly, and interval', () => {
  const jan31 = new Date('2026-01-31T04:00:00.000Z'); // 09:30 IST

  const monthly = computeNextAutomationRunAt(
    { trigger_type: 'schedule', frequency: 'monthly', execution_time: '09:00', timezone: 'Asia/Kolkata' },
    jan31,
  );
  // 2026 is not a leap year -> clamps to Feb 28 09:00 IST (03:30 UTC)
  assertEqual(monthly?.toISOString(), '2026-02-28T03:30:00.000Z', 'Jan 31 -> Feb 28');

  const weekly = computeNextAutomationRunAt(
    { trigger_type: 'schedule', frequency: 'weekly', execution_time: '09:00', timezone: 'Asia/Kolkata' },
    jan31,
  );
  assertEqual(weekly?.toISOString(), '2026-02-07T03:30:00.000Z', 'weekly +7d');

  const hourly = computeNextAutomationRunAt(
    { trigger_type: 'schedule', frequency: 'hourly' },
    new Date('2026-12-30T10:17:00.000Z'),
  );
  assertEqual(hourly?.toISOString(), '2026-12-30T11:00:00.000Z', 'next hour boundary');

  const interval = computeNextAutomationRunAt(
    { trigger_type: 'interval', frequency: 'interval' },
    new Date('2026-12-30T10:17:00.000Z'),
  );
  assertEqual(interval?.toISOString(), '2026-12-30T11:17:00.000Z', 'interval +1h');
});

Deno.test('computeNextCronDate evaluates 5-field cron in user timezone', () => {
  // 0 8 * * 1-5 in Asia/Kolkata after Friday 2027-01-01 08:00 IST -> Monday 2027-01-04 08:00 IST
  const next = computeNextCronDate('0 8 * * 1-5', 'Asia/Kolkata', new Date('2027-01-01T02:30:00.000Z'));
  assertEqual(next?.toISOString(), '2027-01-04T02:30:00.000Z', 'cron skips weekend');

  // Invalid cron returns null
  assertEqual(computeNextCronDate('bad cron', 'UTC', new Date()), null, 'invalid cron returns null');
});

Deno.test('computeNextAutomationRunAt returns null for one-time, custom-without-cron, and past end_date', () => {
  const now = new Date('2026-12-30T04:00:00.000Z');
  assertEqual(computeNextAutomationRunAt({ trigger_type: 'manual', frequency: 'daily' }, now), null, 'manual');
  assertEqual(computeNextAutomationRunAt({ trigger_type: 'deadline', frequency: 'daily' }, now), null, 'deadline');
  assertEqual(computeNextAutomationRunAt({ trigger_type: 'schedule', frequency: 'deadline_relative' }, now), null, 'deadline_relative');
  assertEqual(computeNextAutomationRunAt({ trigger_type: 'schedule', frequency: 'custom', cron_expression: null }, now), null, 'custom without cron');

  const ended = computeNextAutomationRunAt(
    {
      trigger_type: 'schedule',
      frequency: 'daily',
      execution_time: '08:00',
      timezone: 'Asia/Kolkata',
      end_date: '2026-12-30',
    },
    now,
  );
  assertEqual(ended, null, 'next day past end_date returns null');
});

Deno.test('computeNextReminderDate handles all supported recurrences with timezone awareness', () => {
  assertEqual(computeNextReminderDate('2026-12-30T03:00:00.000Z', 'none'), null, 'none');
  assertEqual(
    computeNextReminderDate('2026-12-30T03:00:00.000Z', 'daily')?.toISOString(),
    '2026-12-31T03:00:00.000Z',
    'daily',
  );
  assertEqual(
    computeNextReminderDate('2026-12-30T03:00:00.000Z', 'alternate_days')?.toISOString(),
    '2027-01-01T03:00:00.000Z',
    'alternate_days',
  );
  // Friday 2027-01-01 08:30 IST -> Monday 2027-01-04 08:30 IST
  assertEqual(
    computeNextReminderDate('2027-01-01T03:00:00.000Z', 'weekdays', 'Asia/Kolkata')?.toISOString(),
    '2027-01-04T03:00:00.000Z',
    'weekdays skips weekend',
  );
  assertEqual(
    computeNextReminderDate('2026-12-30T03:00:00.000Z', 'weekly')?.toISOString(),
    '2027-01-06T03:00:00.000Z',
    'weekly',
  );
  // Jan 31 09:00 IST -> Feb 28 09:00 IST
  assertEqual(
    computeNextReminderDate('2026-01-31T03:30:00.000Z', 'monthly', 'Asia/Kolkata')?.toISOString(),
    '2026-02-28T03:30:00.000Z',
    'monthly clamps day',
  );
  assertEqual(computeNextReminderDate('not-a-date', 'daily'), null, 'invalid date');
});

Deno.test('Simulated repeated scheduler calls on an overdue automation enqueue exactly one job', () => {
  interface AutoRow {
    id: string;
    status: string;
    next_run_at: string | null;
    trigger_type: string;
    frequency: string;
    execution_time: string;
    timezone: string;
  }

  const auto: AutoRow = {
    id: 'a-overdue',
    status: 'active',
    next_run_at: '2026-12-29T02:30:00.000Z', // overdue by 29 hours
    trigger_type: 'schedule',
    frequency: 'daily',
    execution_time: '08:00',
    timezone: 'Asia/Kolkata',
  };
  const jobs = new Map<string, { automationId: string; scheduledFor: string }>();

  function runSchedulerTick(nowIso: string): { enqueued: number; skipped: number } {
    const now = new Date(nowIso);
    if (auto.status !== 'active' || !auto.next_run_at || auto.next_run_at > nowIso) {
      return { enqueued: 0, skipped: 0 };
    }
    const dueSlotIso = auto.next_run_at;
    const nextRun = computeNextAutomationRunAt(auto, now);
    // CAS advancement
    auto.next_run_at = nextRun ? nextRun.toISOString() : null;
    auto.status = nextRun ? 'active' : 'paused';

    const key = buildScheduledJobIdempotencyKey(auto.id, dueSlotIso);
    if (jobs.has(key)) return { enqueued: 0, skipped: 1 };
    jobs.set(key, { automationId: auto.id, scheduledFor: dueSlotIso });
    return { enqueued: 1, skipped: 0 };
  }

  // Call at 13:00 IST, 13:01 IST, 13:02 IST, 13:03 IST
  const r1 = runSchedulerTick('2026-12-30T07:30:00.000Z');
  const r2 = runSchedulerTick('2026-12-30T07:31:00.000Z');
  const r3 = runSchedulerTick('2026-12-30T07:32:00.000Z');
  const r4 = runSchedulerTick('2026-12-30T07:33:00.000Z');

  assertEqual(r1.enqueued, 1, 'first tick enqueues');
  assertEqual(r2.enqueued + r3.enqueued + r4.enqueued, 0, 'subsequent ticks do NOT flood');
  assertEqual(jobs.size, 1, 'exactly one job created');
  assertEqual(auto.next_run_at, '2026-12-31T02:30:00.000Z', 'advanced to next day 08:00 IST');
});

Deno.test('Scenarios 1-5: One-time final run executes once while manually paused automations stay blocked', () => {
  // 1-4. Scheduler atomically enqueues final job & pauses parent with final_schedule_enqueued
  const finalAuto = { status: 'paused', pause_reason: 'final_schedule_enqueued' };
  const finalJob = {
    idempotency_key: buildScheduledJobIdempotencyKey('auto-1', '2026-12-30T02:30:00.000Z'),
    is_final_occurrence: true,
  };
  const allowFinal = evaluateWorkerAutomationGate(finalAuto, finalJob);
  assertEqual(allowFinal.allowed, true, 'legitimate final scheduled job must NOT be cancelled');
  if (allowFinal.allowed) {
    assertEqual(allowFinal.isFinalOccurrence, true, 'marks final occurrence to consume flag');
  }

  // After terminal completion, pause_reason becomes completed_one_time -> second run blocked
  const consumedAuto = { status: 'paused', pause_reason: 'completed_one_time' };
  const blockedReuse = evaluateWorkerAutomationGate(consumedAuto, finalJob);
  assertEqual(blockedReuse.allowed, false, 'consumed one-time marker cannot be reused');

  // Non-scheduled manual job cannot sneak in under final_schedule_enqueued
  const manualJobWhileFinal = { idempotency_key: 'manual:auto-1:123', is_final_occurrence: true };
  const blockedManualKey = evaluateWorkerAutomationGate(finalAuto, manualJobWhileFinal);
  assertEqual(blockedManualKey.allowed, false, 'manual job key blocked on paused parent');

  // Flag missing on job cannot sneak in under final_schedule_enqueued
  const unflaggedJob = { idempotency_key: 'sched:auto-1:2026-12-30T02:30:00.000Z', is_final_occurrence: false };
  const blockedUnflagged = evaluateWorkerAutomationGate(finalAuto, unflaggedJob);
  assertEqual(blockedUnflagged.allowed, false, 'non-final job blocked on paused parent');

  // 5. Manually paused automation (including manual pause AFTER final enqueue) stays blocked
  const manuallyPaused = { status: 'paused', pause_reason: 'manual' };
  const blockedManual = evaluateWorkerAutomationGate(manuallyPaused, finalJob);
  assertEqual(blockedManual.allowed, false, 'manually paused automation must stay blocked');
  if (!blockedManual.allowed) {
    assertEqual(blockedManual.reason, 'automation_manually_paused', 'explicit manual pause reason');
  }

  // Legacy paused automation (pause_reason = null) stays blocked
  const legacyPaused = { status: 'paused', pause_reason: null };
  assertEqual(evaluateWorkerAutomationGate(legacyPaused, finalJob).allowed, false, 'legacy null pause_reason stays blocked');

  // Active recurring automation is allowed
  assertEqual(
    evaluateWorkerAutomationGate({ status: 'active', pause_reason: null }, { idempotency_key: 'sched:r:1', is_final_occurrence: false }).allowed,
    true,
    'active automation allowed',
  );

  // Missing provider pause stays blocked
  assertEqual(
    evaluateWorkerAutomationGate({ status: 'paused', pause_reason: 'missing_provider' }, finalJob).allowed,
    false,
    'missing_provider paused automation stays blocked',
  );

  // Deleted/missing automation stays blocked
  assertEqual(evaluateWorkerAutomationGate(null, finalJob).allowed, false, 'missing automation blocked');
});

Deno.test('Scenario 9: findSensitiveActionStep enforces approval for explicit flag AND TOOL_REGISTRY write tools', () => {
  const explicitFlag = findSensitiveActionStep(
    [{ toolId: 'custom.action', requiresApproval: true, title: 'Custom' }],
    getToolDefinition,
  );
  assert(Boolean(explicitFlag), 'explicit requiresApproval=true triggers approval');

  // Even when requiresApproval is omitted, gmail.send & calendar.createEvent require approval!
  const gmailSend = findSensitiveActionStep(
    [{ toolId: 'gmail.send', title: 'Send email' }],
    getToolDefinition,
  );
  assertEqual(gmailSend?.toolId, 'gmail.send', 'gmail.send always requires formal approval');

  const calCreate = findSensitiveActionStep(
    [{ toolId: 'calendar.createEvent', title: 'Create event' }],
    getToolDefinition,
  );
  assertEqual(calCreate?.toolId, 'calendar.createEvent', 'calendar.createEvent always requires formal approval');

  // Read-only tools do not falsely trigger approval
  const readOnly = findSensitiveActionStep(
    [{ toolId: 'gmail.search', title: 'Search inbox' }],
    getToolDefinition,
  );
  assertEqual(readOnly, undefined, 'read-only tool does not require approval');
});

Deno.test('Scenarios 6, 7 & 10: Atomic enqueue/dispatch RPC simulation prevents crash loss and duplicates', () => {
  // Simulate transactional enqueue_due_automation_job
  interface SimAuto {
    id: string;
    status: 'active' | 'paused';
    next_run_at: string | null;
    pause_reason: string | null;
  }
  const simAuto: SimAuto = {
    id: 'one-time-1',
    status: 'active',
    next_run_at: '2026-12-30T02:30:00.000Z',
    pause_reason: null,
  };
  const simJobs = new Map<string, { isFinal: boolean }>();

  function atomicEnqueue(dueSlot: string, nextRunAt: string | null, key: string, failMidTxn: boolean): string {
    const snapshot = { ...simAuto };
    if (simAuto.status !== 'active' || simAuto.next_run_at !== dueSlot) return 'skipped_race';
    try {
      const existed = simJobs.has(key);
      if (!existed) simJobs.set(key, { isFinal: nextRunAt === null });
      if (failMidTxn) throw new Error('SIMULATED_CRASH');
      simAuto.next_run_at = nextRunAt;
      simAuto.status = nextRunAt === null ? 'paused' : 'active';
      simAuto.pause_reason = nextRunAt === null ? 'final_schedule_enqueued' : null;
      return existed ? 'duplicate' : nextRunAt === null ? 'enqueued_final' : 'enqueued';
    } catch {
      // Postgres rolls back BOTH insert and update together
      if (simJobs.has(key)) simJobs.delete(key);
      Object.assign(simAuto, snapshot);
      throw new Error('ROLLED_BACK');
    }
  }

  // Crash during enqueue rolls back both job and next_run_at -> NO silent loss!
  let crashed = false;
  try {
    atomicEnqueue('2026-12-30T02:30:00.000Z', null, 'sched:one-time-1:2026-12-30T02:30:00.000Z', true);
  } catch {
    crashed = true;
  }
  assert(crashed, 'simulated crash threw');
  assertEqual(simAuto.status, 'active', 'crash rolled back status to active');
  assertEqual(simAuto.next_run_at, '2026-12-30T02:30:00.000Z', 'crash rolled back next_run_at');
  assertEqual(simJobs.size, 0, 'crash left no orphan job');

  // Next tick retries cleanly and enqueues final job atomically
  assertEqual(
    atomicEnqueue('2026-12-30T02:30:00.000Z', null, 'sched:one-time-1:2026-12-30T02:30:00.000Z', false),
    'enqueued_final',
    'retry succeeds atomically',
  );
  assertEqual(simAuto.status, 'paused', 'parent paused on final run');
  assertEqual(simAuto.pause_reason, 'final_schedule_enqueued', 'pause_reason marks scheduler pause');
  assertEqual(simAuto.next_run_at, null, 'next_run_at cleared');
  assertEqual(simJobs.get('sched:one-time-1:2026-12-30T02:30:00.000Z')?.isFinal, true, 'job flagged final');

  // Duplicate tick sees paused parent -> skipped_race
  assertEqual(
    atomicEnqueue('2026-12-30T02:30:00.000Z', null, 'sched:one-time-1:2026-12-30T02:30:00.000Z', false),
    'skipped_race',
    'duplicate tick skipped',
  );

  // Simulate transactional dispatch_due_reminder
  const simRem = { remind_at: '2026-12-30T03:00:00.000Z', status: 'scheduled' };
  const simNotifs = new Set<string>();

  function atomicDispatchReminder(dueAt: string, nextAt: string | null, dedupeKey: string, failMidTxn: boolean): string {
    const snap = { ...simRem };
    if (simRem.remind_at !== dueAt || !['scheduled', 'snoozed'].includes(simRem.status)) return 'skipped_race';
    const existed = simNotifs.has(dedupeKey);
    try {
      simNotifs.add(dedupeKey);
      if (failMidTxn) throw new Error('SIMULATED_CRASH');
      if (nextAt) {
        simRem.remind_at = nextAt;
        simRem.status = 'scheduled';
      } else {
        simRem.status = 'completed';
      }
      return existed ? 'duplicate' : 'dispatched';
    } catch {
      if (!existed) simNotifs.delete(dedupeKey);
      Object.assign(simRem, snap);
      throw new Error('ROLLED_BACK');
    }
  }

  let remCrashed = false;
  try {
    atomicDispatchReminder('2026-12-30T03:00:00.000Z', '2026-12-31T03:00:00.000Z', 'reminder:r1:2026-12-30T03:00:00.000Z', true);
  } catch {
    remCrashed = true;
  }
  assert(remCrashed, 'reminder crash threw');
  assertEqual(simRem.remind_at, '2026-12-30T03:00:00.000Z', 'crash did NOT advance remind_at');
  assertEqual(simNotifs.size, 0, 'crash left no orphan notification');

  assertEqual(
    atomicDispatchReminder('2026-12-30T03:00:00.000Z', '2026-12-31T03:00:00.000Z', 'reminder:r1:2026-12-30T03:00:00.000Z', false),
    'dispatched',
    'retry dispatches atomically',
  );
  assertEqual(simRem.remind_at, '2026-12-31T03:00:00.000Z', 'remind_at advanced with notification');
  assertEqual(
    atomicDispatchReminder('2026-12-30T03:00:00.000Z', '2026-12-31T03:00:00.000Z', 'reminder:r1:2026-12-30T03:00:00.000Z', false),
    'skipped_race',
    'duplicate invocation skipped',
  );
});

Deno.test('Static invariants: atomic RPCs, worker gate, honest reporting, Vault secrets, and migration 0017 parity', async () => {
  const schedulerSrc = await Deno.readTextFile(new URL('../automation-scheduler/index.ts', import.meta.url));
  assert(!schedulerSrc.includes("toISOString().slice(0, 16)"), 'scheduler must not use clock-minute bucket key');
  assert(schedulerSrc.includes("rpc('enqueue_due_automation_job'"), 'scheduler uses atomic DB RPC');
  assert(!schedulerSrc.includes(".from('automation_jobs').insert("), 'scheduler must not insert job outside atomic RPC');

  const runSrc = await Deno.readTextFile(new URL('../automation-run/index.ts', import.meta.url));
  assert(!runSrc.includes('automation_pending_runner'), 'must use valid notifications_category_check value');
  assert(runSrc.includes('evaluateWorkerAutomationGate'), 'worker uses final-occurrence gate helper');
  assert(runSrc.includes('executeAutomationPlan'), 'worker delegates to background execution engine');
  assert(runSrc.includes("'completed_one_time'"), 'worker consumes final pause marker on terminal outcome');
  assert(runSrc.includes("dedupe_key: `auto_run:"), 'run notification deduplicated');
  assert(runSrc.includes("dedupe_key: `auto_appr:"), 'approval notification deduplicated');
  assert(runSrc.includes("dedupe_key: `auto_disc:"), 'disconnect notification deduplicated');

  const execSrc = await Deno.readTextFile(new URL('./automationExecutor.ts', import.meta.url));
  assert(execSrc.includes('getToolDefinition'), 'executor validates against TOOL_REGISTRY');
  assert(execSrc.includes('validateDeviceAction'), 'executor validates device actions against allowlist');
  assert(execSrc.includes('assertDeviceCanExecute'), 'executor checks device ownership/capability/online');
  assert(execSrc.includes('classifyProviderFailure'), 'executor classifies credential expiry vs transient errors');
  assert(execSrc.includes('SKIP_REPLAY_STATUSES'), 'executor prevents step replay on retries');

  const reminderSrc = await Deno.readTextFile(new URL('../reminder-dispatch/index.ts', import.meta.url));
  assert(reminderSrc.includes("rpc('dispatch_due_reminder'"), 'reminder-dispatch uses atomic DB RPC');
  assert(!reminderSrc.includes(".from('notifications').insert("), 'reminder-dispatch must not insert outside atomic RPC');
  assert(reminderSrc.includes('computeNextReminderDate'), 'reminder-dispatch uses shared TZ-aware helper');

  const manageSrc = await Deno.readTextFile(new URL('../automation-manage/index.ts', import.meta.url));
  assert(manageSrc.includes('computeNextAutomationRunAt'), 'automation-manage computes next_run_at on resume/update');
  assert(manageSrc.includes("pause_reason: 'manual'"), 'manual pause/create explicitly marks pause_reason=manual');
  assert(manageSrc.includes('pause_reason: null'), 'resume clears pause_reason');
  assert(manageSrc.includes('INVALID_ACTION'), 'automation-manage rejects unknown actions');
  assert(manageSrc.includes('safeTimezone'), 'automation-manage validates timezone');

  const mig0017 = await Deno.readTextFile(new URL('../../migrations/202612300017_atomic_scheduling_rpcs.sql', import.meta.url));
  const setupSql = await Deno.readTextFile(new URL('../../../AGENTX_SCHEDULING_SAFETY_SETUP.sql', import.meta.url));
  assertEqual(mig0017, setupSql, 'migration 0017 and SETUP SQL are byte-identical');
  assert(mig0017.includes('for update skip locked'), 'RPCs lock rows with skip locked');
  assert(mig0017.includes('on conflict (idempotency_key) do nothing'), 'job insert is idempotent');
  assert(mig0017.includes('on conflict (user_id, dedupe_key) do nothing'), 'notification insert is idempotent');
  assert(mig0017.includes("set search_path to ''"), 'SECURITY DEFINER uses empty search_path');
  assert(mig0017.includes('from public, anon, authenticated;'), 'RPCs revoked from non-service roles');

  const verifySql = await Deno.readTextFile(new URL('../../../AGENTX_SCHEDULING_SAFETY_VERIFY.sql', import.meta.url));
  assert(verifySql.includes('has_function_privilege'), 'VERIFY checks RPC privileges');
  assert(!/\b(insert|update|delete|alter|drop|create)\b/i.test(verifySql), 'VERIFY SQL is strictly read-only');

  const cronSql = await Deno.readTextFile(new URL('../../../AGENTX_PG_CRON_SETUP.sql', import.meta.url));
  assert(cronSql.includes("'agentx_functions_base_url'"), 'Vault secret name agentx_functions_base_url matches');
  assert(cronSql.includes("'agentx_automation_cron_secret'"), 'Vault secret name agentx_automation_cron_secret matches');
  assert(!cronSql.includes('toISOString().slice(0, 16)'), 'pg_cron SQL comment matches new strategy');
});
