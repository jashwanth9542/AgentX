/**
 * Reliable, error-checked Emergency Stop & task/plan cancellation helpers.
 *
 * Guarantees:
 * - Every database operation's error is inspected; never emits fake cancellation success.
 * - Already-completed and already-failed records are NEVER overwritten.
 * - Running tasks are transitioned to cancelled AND reported in `inFlightOperations`
 *   so users know an already-dispatched external call may still complete on the provider side.
 * - Cancels linked execution_plans (updating both status column and plan_data.status),
 *   pending approvals, and queued device_actions atomically per-query with user_id scoping.
 * - Duplicate cancellations are idempotent and return clean counts.
 */

const ACTIVE_TASK_STATUSES = [
  'queued',
  'understanding',
  'planning',
  'running',
  'waiting_for_permission',
  'waiting_for_approval',
  'waiting_for_credentials',
  'waiting_for_device',
];

const ACTIVE_PLAN_STATUSES = [
  'planning',
  'queued',
  'running',
  'waiting_for_approval',
  'waiting_for_credentials',
  'waiting_for_device',
];

const ACTIVE_DEVICE_ACTION_STATUSES = ['waiting_for_approval', 'waiting_for_device'];

export interface CancellationFailure {
  table: string;
  code: string;
  message: string;
}

export interface InFlightOperation {
  taskId: string;
  previousStatus: string;
  note: string;
}

export interface CancellationOutcome {
  ok: boolean;
  httpStatus: number;
  status: 'cancelled_all' | 'cancelled' | 'already_cancelled' | 'partial_failure' | 'not_found';
  counts: {
    tasksCancelled: number;
    plansCancelled: number;
    approvalsCancelled: number;
    deviceActionsCancelled: number;
  };
  inFlightOperations: InFlightOperation[];
  failedOperations: CancellationFailure[];
  alreadyCompletedPreserved: boolean;
}

export interface DbErrorLike {
  code?: string;
  message?: string;
}

export interface DbResult<T = Record<string, unknown>> {
  data: T[] | null;
  error: DbErrorLike | null;
}

export interface CancellationDb {
  selectRunningTasks: (userId: string, taskId?: string) => Promise<DbResult<{ id: string; status: string }>>;
  cancelTasks: (userId: string, nowIso: string, taskId?: string) => Promise<DbResult<{ id: string }>>;
  cancelPlans: (userId: string, nowIso: string, taskId?: string, planId?: string) => Promise<DbResult<{ id: string; task_id?: string | null }>>;
  cancelApprovals: (userId: string, nowIso: string, taskId?: string) => Promise<DbResult<{ id: string }>>;
  cancelDeviceActions: (userId: string, nowIso: string, taskId?: string) => Promise<DbResult<{ id: string }>>;
  recordAudit?: (userId: string, eventType: string, summary: string, resourceRef?: string) => Promise<{ error: DbErrorLike | null }>;
}

function safeFailure(table: string, err: DbErrorLike): CancellationFailure {
  return {
    table,
    code: String(err.code ?? 'DB_ERROR').slice(0, 40),
    message: String(err.message ?? 'Database operation failed.').replace(/Bearer\s+\S+/gi, '[REDACTED]').slice(0, 180),
  };
}

// deno-lint-ignore no-explicit-any
export function createSupabaseCancellationDb(admin: any): CancellationDb {
  return {
    async selectRunningTasks(userId: string, taskId?: string) {
      let q = admin
        .from('tasks')
        .select('id, status')
        .eq('user_id', userId)
        .eq('status', 'running');
      if (taskId) q = q.eq('id', taskId);
      const { data, error } = await q;
      return { data: (data as Array<{ id: string; status: string }>) ?? null, error };
    },

    async cancelTasks(userId: string, nowIso: string, taskId?: string) {
      let q = admin
        .from('tasks')
        .update({
          status: 'cancelled',
          completed_at: nowIso,
          summary: taskId ? 'Cancelled by user.' : 'Emergency stop activated.',
        })
        .eq('user_id', userId)
        .in('status', ACTIVE_TASK_STATUSES);
      if (taskId) q = q.eq('id', taskId);
      const { data, error } = await q.select('id');
      return { data: (data as Array<{ id: string }>) ?? null, error };
    },

    async cancelPlans(userId: string, _nowIso: string, taskId?: string, planId?: string) {
      let selectQ = admin
        .from('execution_plans')
        .select('id, task_id, plan_data')
        .eq('user_id', userId)
        .in('status', ACTIVE_PLAN_STATUSES);
      if (taskId) selectQ = selectQ.eq('task_id', taskId);
      if (planId) selectQ = selectQ.eq('id', planId);

      const { data: rows, error: selErr } = await selectQ;
      if (selErr) return { data: null, error: selErr };
      if (!rows || rows.length === 0) return { data: [], error: null };

      const cancelled: Array<{ id: string; task_id?: string | null }> = [];
      for (const row of rows as Array<{ id: string; task_id?: string | null; plan_data?: Record<string, unknown> }>) {
        const nextPlanData =
          row.plan_data && typeof row.plan_data === 'object'
            ? { ...row.plan_data, status: 'cancelled', failureReason: 'CANCELLED_BY_USER' }
            : { status: 'cancelled', failureReason: 'CANCELLED_BY_USER' };

        const { data: upd, error: updErr } = await admin
          .from('execution_plans')
          .update({ status: 'cancelled', plan_data: nextPlanData })
          .eq('id', row.id)
          .eq('user_id', userId)
          .in('status', ACTIVE_PLAN_STATUSES)
          .select('id, task_id');
        if (updErr) return { data: cancelled, error: updErr };
        if (Array.isArray(upd) && upd.length > 0) {
          cancelled.push(upd[0] as { id: string; task_id?: string | null });
        }
      }
      return { data: cancelled, error: null };
    },

    async cancelApprovals(userId: string, nowIso: string, taskId?: string) {
      let q = admin
        .from('approvals')
        .update({ status: 'cancelled', decided_at: nowIso })
        .eq('user_id', userId)
        .eq('status', 'pending');
      if (taskId) q = q.eq('task_id', taskId);
      const { data, error } = await q.select('id');
      return { data: (data as Array<{ id: string }>) ?? null, error };
    },

    async cancelDeviceActions(userId: string, _nowIso: string, taskId?: string) {
      let q = admin
        .from('device_actions')
        .update({ status: 'cancelled' })
        .eq('user_id', userId)
        .in('status', ACTIVE_DEVICE_ACTION_STATUSES);
      if (taskId) q = q.eq('task_id', taskId);
      const { data, error } = await q.select('id');
      return { data: (data as Array<{ id: string }>) ?? null, error };
    },

    async recordAudit(userId: string, eventType: string, summary: string, resourceRef?: string) {
      const { error } = await admin.from('audit_logs').insert({
        user_id: userId,
        event_type: eventType,
        summary,
        ...(resourceRef ? { resource_ref: resourceRef } : {}),
      });
      return { error };
    },
  };
}

export async function runCancellation(
  db: CancellationDb,
  params: { userId: string; cancelAll?: boolean; taskId?: string; planId?: string; nowIso?: string },
): Promise<CancellationOutcome> {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const failedOperations: CancellationFailure[] = [];
  const inFlightOperations: InFlightOperation[] = [];
  const counts = {
    tasksCancelled: 0,
    plansCancelled: 0,
    approvalsCancelled: 0,
    deviceActionsCancelled: 0,
  };

  // 1. Detect any currently running tasks that may have an in-flight external HTTP call.
  if (params.cancelAll || params.taskId) {
    const runRes = await db.selectRunningTasks(params.userId, params.taskId);
    if (runRes.error) {
      failedOperations.push(safeFailure('tasks_running_check', runRes.error));
    } else {
      for (const r of runRes.data ?? []) {
        inFlightOperations.push({
          taskId: r.id,
          previousStatus: r.status,
          note:
            'This task was already running; an already-dispatched external call may still complete on the provider side, while downstream steps and approvals have been cancelled.',
        });
      }
    }
  }

  // 2. Cancel pending approvals FIRST so nothing newly approved can start during stop.
  const apprRes = await db.cancelApprovals(params.userId, nowIso, params.taskId);
  if (apprRes.error) {
    failedOperations.push(safeFailure('approvals', apprRes.error));
  } else {
    counts.approvalsCancelled = (apprRes.data ?? []).length;
  }

  // 3. Cancel queued/waiting device actions before they are polled.
  const devRes = await db.cancelDeviceActions(params.userId, nowIso, params.taskId);
  if (devRes.error) {
    failedOperations.push(safeFailure('device_actions', devRes.error));
  } else {
    counts.deviceActionsCancelled = (devRes.data ?? []).length;
  }

  // 4. Cancel active execution plans (both status column and plan_data.status).
  const planRes = await db.cancelPlans(params.userId, nowIso, params.taskId, params.planId);
  if (planRes.error) {
    failedOperations.push(safeFailure('execution_plans', planRes.error));
    counts.plansCancelled = (planRes.data ?? []).length;
  } else {
    counts.plansCancelled = (planRes.data ?? []).length;
  }

  // 5. Cancel active tasks (never overwrites completed, failed, expired, or already-cancelled).
  const taskRes = await db.cancelTasks(params.userId, nowIso, params.taskId);
  if (taskRes.error) {
    failedOperations.push(safeFailure('tasks', taskRes.error));
  } else {
    counts.tasksCancelled = (taskRes.data ?? []).length;
  }

  // 6. Best-effort audit record (record failure cleanly if DB insert errors).
  if (db.recordAudit) {
    const auditRes = await db.recordAudit(
      params.userId,
      params.cancelAll ? 'emergency_stop' : 'task_cancelled',
      `Cancelled tasks=${counts.tasksCancelled}, plans=${counts.plansCancelled}, approvals=${counts.approvalsCancelled}, device_actions=${counts.deviceActionsCancelled}, errors=${failedOperations.length}.`,
      params.taskId ?? params.planId,
    );
    if (auditRes.error) {
      failedOperations.push(safeFailure('audit_logs', auditRes.error));
    }
  }

  const totalCancelled =
    counts.tasksCancelled + counts.plansCancelled + counts.approvalsCancelled + counts.deviceActionsCancelled;

  if (failedOperations.length > 0) {
    return {
      ok: false,
      httpStatus: 500,
      status: 'partial_failure',
      counts,
      inFlightOperations,
      failedOperations,
      alreadyCompletedPreserved: true,
    };
  }

  if (params.cancelAll) {
    return {
      ok: true,
      httpStatus: 200,
      status: 'cancelled_all',
      counts,
      inFlightOperations,
      failedOperations,
      alreadyCompletedPreserved: true,
    };
  }

  return {
    ok: true,
    httpStatus: 200,
    status: totalCancelled > 0 ? 'cancelled' : 'already_cancelled',
    counts,
    inFlightOperations,
    failedOperations,
    alreadyCompletedPreserved: true,
  };
}
