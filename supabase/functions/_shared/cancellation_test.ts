/**
 * Regression tests for Emergency Stop, cancellation races, partial DB failure,
 * duplicate cancellation, completed-action preservation, in-flight reporting,
 * and uniform CORS header compatibility.
 */

import { runCancellation, type CancellationDb } from './cancellation.ts';
import { buildCorsHeaders, handleCorsPreflight } from './cors.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}
function assertEqual<T>(actual: T, expected: T, msg: string): void {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${msg} (expected=${JSON.stringify(expected)}, actual=${JSON.stringify(actual)})`);
  }
}

Deno.test('Emergency stop cancels active entities in safe order, preserves completed, and reports in-flight tasks', async () => {
  const order: string[] = [];
  const db: CancellationDb = {
    selectRunningTasks: () => {
      order.push('select_running');
      return Promise.resolve({ data: [{ id: 't-run', status: 'running' }], error: null });
    },
    cancelApprovals: () => {
      order.push('cancel_approvals');
      return Promise.resolve({ data: [{ id: 'a-1' }], error: null });
    },
    cancelDeviceActions: () => {
      order.push('cancel_device_actions');
      return Promise.resolve({ data: [{ id: 'd-1' }, { id: 'd-2' }], error: null });
    },
    cancelPlans: () => {
      order.push('cancel_plans');
      return Promise.resolve({ data: [{ id: 'p-1', task_id: 't-run' }], error: null });
    },
    cancelTasks: () => {
      order.push('cancel_tasks');
      return Promise.resolve({ data: [{ id: 't-run' }, { id: 't-wait' }], error: null });
    },
    recordAudit: () => {
      order.push('audit');
      return Promise.resolve({ error: null });
    },
  };

  const out = await runCancellation(db, { userId: 'u-1', cancelAll: true });
  assertEqual(out.ok, true, 'Emergency stop succeeded');
  assertEqual(out.httpStatus, 200, 'HTTP 200');
  assertEqual(out.status, 'cancelled_all', 'status=cancelled_all');
  assertEqual(out.counts.approvalsCancelled, 1, '1 approval cancelled');
  assertEqual(out.counts.deviceActionsCancelled, 2, '2 device actions cancelled');
  assertEqual(out.counts.plansCancelled, 1, '1 plan cancelled');
  assertEqual(out.counts.tasksCancelled, 2, '2 tasks cancelled');
  assertEqual(out.inFlightOperations.length, 1, '1 running operation reported honestly');
  assertEqual(out.inFlightOperations[0].taskId, 't-run', 'Correct in-flight taskId');
  assertEqual(out.alreadyCompletedPreserved, true, 'Completed actions preserved');
  assertEqual(order.join(','), 'select_running,cancel_approvals,cancel_device_actions,cancel_plans,cancel_tasks,audit', 'Approvals & devices cancelled before plans/tasks');
});

Deno.test('Partial DB failure returns ok=false, HTTP 500, partial_failure (NEVER fake success)', async () => {
  const db: CancellationDb = {
    selectRunningTasks: () => Promise.resolve({ data: [], error: null }),
    cancelApprovals: () => Promise.resolve({ data: [{ id: 'a-1' }], error: null }),
    cancelDeviceActions: () => Promise.resolve({ data: [], error: null }),
    cancelPlans: () =>
      Promise.resolve({ data: null, error: { code: '42501', message: 'permission denied for table execution_plans' } }),
    cancelTasks: () => Promise.resolve({ data: [{ id: 't-1' }], error: null }),
    recordAudit: () => Promise.resolve({ error: null }),
  };

  const out = await runCancellation(db, { userId: 'u-1', cancelAll: true });
  assertEqual(out.ok, false, 'Must report failure');
  assertEqual(out.httpStatus, 500, 'Must return HTTP 500');
  assertEqual(out.status, 'partial_failure', 'status=partial_failure');
  assertEqual(out.failedOperations.length, 1, '1 failed op recorded');
  assertEqual(out.failedOperations[0].table, 'execution_plans', 'Correct failing table');
  assertEqual(out.failedOperations[0].code, '42501', 'PG error code preserved safely');
  assertEqual(out.counts.approvalsCancelled, 1, 'Still reports approvals that were cancelled');
  assertEqual(out.counts.tasksCancelled, 1, 'Still reports tasks that were cancelled');
});

Deno.test('Duplicate cancellation is idempotent and returns already_cancelled with zero errors', async () => {
  let first = true;
  const db: CancellationDb = {
    selectRunningTasks: () => Promise.resolve({ data: [], error: null }),
    cancelApprovals: () => Promise.resolve({ data: [], error: null }),
    cancelDeviceActions: () => Promise.resolve({ data: [], error: null }),
    cancelPlans: () => Promise.resolve({ data: [], error: null }),
    cancelTasks: () => {
      if (first) {
        first = false;
        return Promise.resolve({ data: [{ id: 't-1' }], error: null });
      }
      return Promise.resolve({ data: [], error: null });
    },
  };

  const run1 = await runCancellation(db, { userId: 'u-1', taskId: 't-1' });
  const run2 = await runCancellation(db, { userId: 'u-1', taskId: 't-1' });
  assertEqual(run1.status, 'cancelled', 'First cancel marks cancelled');
  assertEqual(run2.status, 'already_cancelled', 'Second cancel is idempotent');
  assertEqual(run2.ok, true, 'Duplicate cancel returns ok=true');
  assertEqual(run2.httpStatus, 200, 'Duplicate cancel returns HTTP 200');
  assertEqual(run2.counts.tasksCancelled, 0, 'Zero tasks re-cancelled');
});

Deno.test('CORS allows all 6 required frontend headers and rejects untrusted origins', () => {
  const req = new Request('https://kxkgnyaztqtodqgvfkgz.supabase.co/functions/v1/companion', {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://localhost:5173',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'authorization, apikey, content-type, x-client-info, x-correlation-id, x-request-id',
    },
  });
  const pre = handleCorsPreflight(req);
  assert(pre !== null && pre.status === 204, 'OPTIONS returns 204');
  const hdrs = buildCorsHeaders(req) as Record<string, string>;
  const allowed = hdrs['Access-Control-Allow-Headers'].toLowerCase();
  for (const h of ['authorization', 'apikey', 'content-type', 'x-client-info', 'x-correlation-id', 'x-request-id']) {
    assert(allowed.includes(h), `CORS must allow header "${h}"`);
  }
  assertEqual(hdrs['Access-Control-Allow-Origin'], 'http://localhost:5173', 'Echoes allowlisted origin');

  const evil = handleCorsPreflight(
    new Request('https://kxkgnyaztqtodqgvfkgz.supabase.co/functions/v1/companion', {
      method: 'OPTIONS',
      headers: { Origin: 'https://attacker.example.com' },
    }),
  );
  assertEqual(evil?.status, 403, 'Untrusted origin rejected with 403');
});

Deno.test('plan_resume blocks cancelled plans via column, plan_data, and linked task checks', async () => {
  const companionSrc = await Deno.readTextFile(new URL('../companion/index.ts', import.meta.url));
  assert(
    companionSrc.includes("row.status === 'cancelled' || planObj.status === 'cancelled'"),
    'plan_resume must block both column and plan_data cancelled status',
  );
  assert(
    companionSrc.includes("linkedTask?.status === 'cancelled'"),
    'plan_resume must block when linked task is cancelled',
  );
  assert(
    companionSrc.includes('runCancellation(cancelDb'),
    'plan_cancel must delegate to error-checked runCancellation',
  );
});
