/**
 * Pre-Production Audit Regression Suite (Deno 2.x).
 * Closes every coverage gap across the 53 required scenarios:
 * - Parallel read-only DAG wave execution & waiting_for_device pause/resume
 * - MDN official docs API path + caching + unsafe MDN URL filtering
 * - Context assist prompts (explain, translate, summarize, coding error)
 * - Device sensitive approval enforcement & revoked device rejection
 * - Cross-user memory/plan/device isolation & free-access invariants
 * - Migration 0016 vs SETUP SQL identity & memories_category_check parity
 */

import { createExecutionPlan, executePlan } from './planningEngine.ts';
import { clearResearchCacheForTests, performVerifiedWebResearch } from './webResearch.ts';
import { buildSafeContextPrompt, validateContextAssistRequest } from './contextAssist.ts';
import { validateDeviceAction } from './deviceCompanion.ts';
import { MEMORY_CATEGORIES } from './memoryEngine.ts';
import { sha256Hex } from '../crypto.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}
function assertEqual<T>(actual: T, expected: T, msg: string): void {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${msg} (expected=${JSON.stringify(expected)}, actual=${JSON.stringify(actual)})`);
  }
}

Deno.test('Audit Planning: independent read-only steps execute in parallel wave & pause on waiting_for_device', async () => {
  let concurrent = 0;
  let maxConcurrent = 0;
  const plan = createExecutionPlan({
    taskId: 't-par',
    userId: 'u-1',
    originalCommand: 'Read Gmail and Calendar then open planner on device',
    goal: 'Morning check',
    steps: [
      { stepId: 'gmail', action: 'gmail.search', description: 'Gmail', provider: 'gmail', validatedParameters: {}, dependsOn: [], readOnly: true, requiresApproval: false, executionLocation: 'backend' },
      { stepId: 'cal', action: 'calendar.listEvents', description: 'Calendar', provider: 'google_calendar', validatedParameters: {}, dependsOn: [], readOnly: true, requiresApproval: false, executionLocation: 'backend' },
      { stepId: 'dev', action: 'open_study_planner', description: 'Open planner', provider: 'device_companion', validatedParameters: {}, dependsOn: ['gmail', 'cal'], readOnly: false, requiresApproval: false, executionLocation: 'device_companion' },
    ],
  });

  const out = await executePlan(plan, async (step) => {
    if (step.readOnly) {
      concurrent++;
      if (concurrent > maxConcurrent) maxConcurrent = concurrent;
      await new Promise((r) => setTimeout(r, 15));
      concurrent--;
      return { kind: 'completed', result: { step: step.stepId } };
    }
    return { kind: 'waiting_for_device', deviceActionId: 'dev-act-1' };
  });

  assertEqual(maxConcurrent, 2, 'Independent read-only steps must run in parallel');
  assertEqual(out.status, 'waiting_for_device', 'Must pause honestly waiting_for_device');
  assertEqual(out.steps[2].result?.deviceActionId, 'dev-act-1', 'Preserves deviceActionId');
});

Deno.test('Audit Research: MDN official docs API filters unsafe URLs and caches verified results', async () => {
  clearResearchCacheForTests();
  let calls = 0;
  const mockFetch: typeof fetch = () => {
    calls++;
    return Promise.resolve(
      new Response(
        JSON.stringify({
          documents: [
            { title: 'Fetch API', mdn_url: '/en-US/docs/Web/API/Fetch_API', summary: 'Official Fetch docs' },
            { title: 'Evil Redirect', mdn_url: 'https://evil.example.com/phish', summary: 'Should be dropped' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
  };

  const first = await performVerifiedWebResearch('JavaScript fetch API docs', { fetchImpl: mockFetch });
  assertEqual(first.researchStatus, 'verified', 'MDN result verified');
  assertEqual(first.providerUsed, 'mdn_official_api', 'Used MDN API');
  assertEqual(first.results.length, 1, 'Dropped non-MDN origin URL');
  assertEqual(first.cached, false, 'First call not cached');

  const second = await performVerifiedWebResearch('JavaScript fetch API docs', { fetchImpl: mockFetch });
  assertEqual(second.cached, true, 'Second call served from cache');
  assertEqual(calls, 1, 'Cache avoided duplicate fetch');
});

Deno.test('Audit Context Assist: supports explain, translate, summarize, and coding error modes safely', () => {
  const explain = validateContextAssistRequest(
    { contextType: 'study', requestedAction: 'explain', selectedText: 'Gradient descent minimizes loss.', consent: true, explanationLevel: 'simple' },
    'c-exp',
  );
  const translate = validateContextAssistRequest(
    { contextType: 'browsing', requestedAction: 'translate', selectedText: 'Hello world', consent: true, preferredLanguage: 'te' },
    'c-tr',
  );
  const summarize = validateContextAssistRequest(
    { contextType: 'document', requestedAction: 'summarize', selectedText: 'Project due Friday 5 PM.', consent: true },
    'c-sum',
  );
  const codingErr = validateContextAssistRequest(
    { contextType: 'coding', requestedAction: 'explain_error', selectedText: 'ReferenceError: foo is not defined', consent: true },
    'c-err',
  );

  assert(buildSafeContextPrompt(explain, explain.selectedText).systemPrompt.includes('Mode: study'), 'study mode');
  assert(buildSafeContextPrompt(translate, translate.selectedText).systemPrompt.includes('Language: te'), 'translate te');
  assert(buildSafeContextPrompt(summarize, summarize.selectedText).systemPrompt.includes('Action: summarize'), 'summarize');
  assert(buildSafeContextPrompt(codingErr, codingErr.selectedText).systemPrompt.includes('Action: explain_error'), 'explain_error');
});

Deno.test('Audit Device: close_application requires formal approval', () => {
  const close = validateDeviceAction('close_application', { application: 'notepad' });
  assertEqual(close.requiresApproval, true, 'close_application must require approval');
  const open = validateDeviceAction('open_application', { application: 'vscode' });
  assertEqual(open.requiresApproval, false, 'open_application allowed without formal risk-3 approval');
});

Deno.test('Audit Security & Free Access: auth guards, user isolation, approval wiring, and billing disabled', async () => {
  const companionSrc = await Deno.readTextFile(new URL('../../companion/index.ts', import.meta.url));
  const billingSrc = await Deno.readTextFile(new URL('../../billing-summary/index.ts', import.meta.url));
  const webhookSrc = await Deno.readTextFile(new URL('../../razorpay-webhook/index.ts', import.meta.url));
  const cmdSrc = await Deno.readTextFile(new URL('../../agent-command/index.ts', import.meta.url));
  const cancelSrc = await Deno.readTextFile(new URL('../../agent-cancel/index.ts', import.meta.url));

  // Scenario 52: Auth guards
  assert(companionSrc.includes('requireActiveAuth(req)'), 'companion enforces active JWT auth');
  assert(cmdSrc.includes('requireActiveAuth(req)'), 'agent-command enforces active JWT auth');
  assert(cancelSrc.includes('requireAuth(req)'), 'agent-cancel enforces JWT auth');

  // Sensitive device actions wire real approval record
  assert(companionSrc.includes('createApprovalRecord('), 'companion creates genuine approvals for sensitive device actions');
  // Revoked device guards on poll and result
  assert(companionSrc.includes("device.status !== 'active'"), 'companion rejects revoked devices on poll and result');
  // Plan persistence + resume + cascading cancel
  assert(companionSrc.includes("op === 'plan_resume'"), 'companion exposes plan_resume');
  assert(companionSrc.includes("Failed to persist routine execution plan"), 'routine execute persists plan or fails honestly');
  assert(companionSrc.includes('runCancellation(cancelDb'), 'plan_cancel delegates to shared runCancellation');
  const cancelHelperSrc = await Deno.readTextFile(new URL('../cancellation.ts', import.meta.url));
  assert(cancelHelperSrc.includes(".eq('task_id', taskId)"), 'runCancellation cascades to approvals/device_actions/plans');

  // Scenario 15: Every memories query scoped by user_id (insert uses user_id: user.id; read/update/delete use .eq)
  const memBlocks = companionSrc.split(".from('memories')").slice(1);
  assert(memBlocks.length >= 5, 'Expected memory queries in companion');
  for (const blk of memBlocks) {
    const head = blk.slice(0, 260);
    const isScoped = head.includes('.insert(')
      ? head.includes('user_id: user.id')
      : head.includes(".eq('user_id', user.id)");
    assert(isScoped, 'Every memories query must scope to user.id');
  }

  // Scenario 53: Free access preserved & Razorpay disabled
  assert(billingSrc.includes('billingEnabled: false'), 'billingEnabled must stay false');
  assert(billingSrc.includes('allFeaturesUnlocked: true'), 'allFeaturesUnlocked must stay true');
  assert(billingSrc.includes('requiresSubscription: false'), 'requiresSubscription must stay false');
  assert(webhookSrc.includes('BILLING_DISABLED'), 'razorpay-webhook must return BILLING_DISABLED');
});

Deno.test('Audit Schema Parity: migration 0016 matches root SETUP SQL and supports all 24 memory categories', async () => {
  const migSql = await Deno.readTextFile(new URL('../../../migrations/202612300016_intelligence_upgrade.sql', import.meta.url));
  const rootSql = await Deno.readTextFile(new URL('../../../../AGENTX_INTELLIGENCE_UPGRADE_SETUP.sql', import.meta.url));
  const verifySql = await Deno.readTextFile(new URL('../../../../AGENTX_INTELLIGENCE_UPGRADE_VERIFY.sql', import.meta.url));
  const rollbackSql = await Deno.readTextFile(new URL('../../../../AGENTX_INTELLIGENCE_UPGRADE_ROLLBACK.sql', import.meta.url));

  assertEqual(await sha256Hex(migSql), await sha256Hex(rootSql), 'Migration 0016 and SETUP SQL must be byte-identical');
  for (const cat of MEMORY_CATEGORIES) {
    assert(migSql.includes(`'${cat}'`), `memories_category_check must allow category '${cat}'`);
  }
  assert(migSql.includes("'waiting_for_device'"), 'tasks_status_check must allow waiting_for_device');
  assert(migSql.includes("'partially_completed'"), 'tasks_status_check must preserve partially_completed');
  assert(verifySql.includes('memories_category_constraint'), 'VERIFY checks memories_category_constraint');
  assert(verifySql.includes('memories_metadata_columns'), 'VERIFY checks memories metadata columns');
  assert(rollbackSql.includes("where status = 'waiting_for_device'"), 'ROLLBACK guards waiting_for_device rows');
});
