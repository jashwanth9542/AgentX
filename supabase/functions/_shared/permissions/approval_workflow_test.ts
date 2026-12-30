/**
 * Isolated Human Approval workflow regression tests (Deno 2.x).
 * Uses zero real Google API calls, zero emails, zero DB mutations.
 *
 * Run with:
 *   deno test --allow-env --allow-read supabase/functions/_shared/permissions/approval_workflow_test.ts
 */

import {
  detectExplicitApprovalRequest,
  extractCalendarEventProposal,
  isConversationalApprovalReply,
  isInformationalExampleQuery,
  validateToolArgumentsForApproval,
} from './approvalIntent.ts';
import { getToolDefinition } from '../tools/registry.ts';
import { canonicalPayloadHash } from '../crypto.ts';
import { buildCorsHeaders, handleCorsPreflight, isOriginAllowed } from '../cors.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

function assertEqual<T>(actual: T, expected: T, msg: string): void {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${msg} (expected=${JSON.stringify(expected)}, actual=${JSON.stringify(actual)})`);
  }
}

Deno.test('Exact live Calendar command triggers explicit approval & parses validated IST proposal', () => {
  const command =
    'Prepare a Google Calendar event titled AgentX Backend Testing for tomorrow from 5 PM to 6 PM IST. Show me the proposed event details and request my approval before creating it.';

  assertEqual(isInformationalExampleQuery(command), false, 'Must not be treated as informational example');
  assertEqual(isConversationalApprovalReply(command), false, 'Must not be treated as bare approval reply');
  assertEqual(detectExplicitApprovalRequest(command), true, 'Must detect explicit approval request');

  // 2026-12-30T08:30:00Z = 2026-12-30 14:00 IST -> tomorrow = 2026-12-31
  const nowUtc = new Date('2026-12-30T08:30:00.000Z');
  const proposal = extractCalendarEventProposal(command, nowUtc, 'Asia/Kolkata');
  assert(proposal.ok, 'Expected valid Calendar proposal extraction');
  assertEqual(proposal.args.summary, 'AgentX Backend Testing', 'Event title extracted accurately');
  assertEqual(proposal.args.start, '2026-12-31T17:00:00+05:30', 'Start timestamp in IST');
  assertEqual(proposal.args.end, '2026-12-31T18:00:00+05:30', 'End timestamp in IST');
  assertEqual(proposal.args.timezone, 'Asia/Kolkata', 'Timezone normalized to Asia/Kolkata');

  const validated = validateToolArgumentsForApproval('calendar.createEvent', proposal.args);
  assert(validated.ok, 'Proposal must pass pre-approval validation');
});

Deno.test('Distinguishes informational examples, actionable proposals, and bare conversational yes', () => {
  assertEqual(
    isInformationalExampleQuery('Give me an example of a Google Calendar event JSON'),
    true,
    'Example request identified',
  );
  assertEqual(
    detectExplicitApprovalRequest('Give me an example of a Google Calendar event JSON'),
    false,
    'Example request must NOT trigger approval creation',
  );
  assertEqual(
    detectExplicitApprovalRequest('How do I create a Google Calendar event?'),
    false,
    'How-to question must NOT trigger approval creation',
  );
  assertEqual(isConversationalApprovalReply('yes'), true, 'Bare yes detected');
  assertEqual(isConversationalApprovalReply('Go ahead!'), true, 'Bare go ahead detected');
  assertEqual(detectExplicitApprovalRequest('yes'), false, 'Bare yes must NOT create or approve actions');
  assertEqual(
    detectExplicitApprovalRequest('Draft an email to bob@example.com and ask for my approval before sending'),
    true,
    'Email approval request detected',
  );
});

Deno.test('Incomplete or invalid proposals are rejected without fabricating fields', () => {
  const missingTime = extractCalendarEventProposal(
    'Prepare a Google Calendar event titled Sprint Sync for tomorrow',
    new Date('2026-12-30T08:30:00.000Z'),
  );
  assert(!missingTime.ok, 'Missing time range must fail extraction');
  assert(missingTime.missing.includes('time_range'), 'Must report missing time_range');

  const badRange = validateToolArgumentsForApproval('calendar.createEvent', {
    summary: 'Invalid Meeting',
    start: '2026-12-31T18:00:00+05:30',
    end: '2026-12-31T17:00:00+05:30',
  });
  assert(!badRange.ok, 'End time before start time must fail validation');

  const badEmail = validateToolArgumentsForApproval('gmail.send', {
    to: 'not-an-email',
    subject: 'Hi',
    body: 'Test',
  });
  assert(!badEmail.ok, 'Invalid email recipient must fail validation');
});

Deno.test('All implemented sensitive external write tools enforce approval by default', () => {
  const mustRequireApproval = [
    'gmail.send',
    'calendar.createEvent',
    'calendar.updateEvent',
    'calendar.deleteEvent',
    'meet.create',
    'drive.createFolder',
    'docs.create',
    'sheets.append',
    'tasks.create',
    'slack.sendMessage',
    'discord.sendMessage',
    'telegram.sendNotification',
    'whatsapp.sendApprovedMessage',
    'linkedin.publishPost',
    'github.createIssue',
    'notion.createPage',
  ];
  for (const id of mustRequireApproval) {
    const tool = getToolDefinition(id);
    assert(tool !== undefined, `Tool missing from registry: ${id}`);
    assertEqual(
      tool.requiresApprovalByDefault || tool.riskLevel >= 3,
      true,
      `Sensitive write tool ${id} must require approval by default or be Risk >= 3`,
    );
  }
});

Deno.test('Canonical payload hash detects any modification to approved payload', async () => {
  const original = {
    summary: 'AgentX Backend Testing',
    start: '2026-12-31T17:00:00+05:30',
    end: '2026-12-31T18:00:00+05:30',
    timezone: 'Asia/Kolkata',
  };
  const reordered = {
    timezone: 'Asia/Kolkata',
    end: '2026-12-31T18:00:00+05:30',
    start: '2026-12-31T17:00:00+05:30',
    summary: 'AgentX Backend Testing',
  };
  const tampered = { ...original, summary: 'Deleted Production Meeting' };

  const h1 = await canonicalPayloadHash(original);
  const h2 = await canonicalPayloadHash(reordered);
  const h3 = await canonicalPayloadHash(tampered);
  assertEqual(h1, h2, 'Key order must not alter canonical hash');
  assert(h1 !== h3, 'Modified payload MUST invalidate prior approval hash');
});

Deno.test('Approval security invariants hold across approval-decision, agent-resume, and engine', async () => {
  const decisionSrc = await Deno.readTextFile(
    new URL('../../approval-decision/index.ts', import.meta.url),
  );
  const resumeSrc = await Deno.readTextFile(
    new URL('../../agent-resume/index.ts', import.meta.url),
  );
  const engineSrc = await Deno.readTextFile(
    new URL('./engine.ts', import.meta.url),
  );
  const commandSrc = await Deno.readTextFile(
    new URL('../../agent-command/index.ts', import.meta.url),
  );

  // Rejection never calls executeTool
  assert(!decisionSrc.includes('executeTool'), 'approval-decision must never execute external tools');
  // Cross-user isolation
  assert(decisionSrc.includes(".eq('user_id', user.id)"), 'approval-decision enforces user isolation');
  assert(resumeSrc.includes(".eq('user_id', user.id)"), 'agent-resume enforces user isolation');
  // Expiration checks
  assert(decisionSrc.includes('APPROVAL_EXPIRED'), 'approval-decision checks expiry');
  assert(resumeSrc.includes('APPROVAL_EXPIRED'), 'agent-resume checks expiry');
  // Duplicate execution / replay prevention
  assert(decisionSrc.includes(".eq('status', 'pending')"), 'approval-decision transitions atomically from pending');
  assert(resumeSrc.includes('ALREADY_EXECUTED'), 'agent-resume blocks executed approvals');
  assert(resumeSrc.includes(".eq('status', 'waiting_for_approval')"), 'agent-resume claims task atomically');
  // Payload hash integrity check
  assert(resumeSrc.includes('PAYLOAD_MISMATCH'), 'agent-resume enforces payload hash match');
  assert(decisionSrc.includes('edited_requires_reapproval'), 'edits require fresh approval');
  // Remembered permissions limited to Risk <= 2 and overridden by requireFreshApproval
  assert(decisionSrc.includes('Number(approval.risk_level) <= 2'), 'Risk 3/4 cannot be remembered');
  assert(engineSrc.includes('options?.requireFreshApproval'), 'explicit fresh approval overrides remembered allow');
  // Persistence failure surfaced honestly
  assert(engineSrc.includes('FAILED_TO_CREATE_APPROVAL'), 'engine surfaces approval persistence errors');
  assert(commandSrc.includes('FAILED_TO_CREATE_APPROVAL'), 'agent-command maps approval persistence errors');
});

Deno.test('CORS handles localhost origins, trailing slashes, empty ALLOWED_ORIGINS, and rejects unknown origins', () => {
  Deno.env.set('ALLOWED_ORIGINS', '');
  Deno.env.set('APP_ORIGIN', 'https://agentx.example.app/');

  assertEqual(isOriginAllowed('http://localhost:5173'), true, 'localhost:5173 allowed');
  assertEqual(isOriginAllowed('http://127.0.0.1:4173'), true, '127.0.0.1:4173 allowed');
  assertEqual(isOriginAllowed('https://agentx.example.app'), true, 'APP_ORIGIN normalized without trailing slash');
  assertEqual(isOriginAllowed('https://evil.example.com'), false, 'Unknown origin blocked');

  const preflightOk = handleCorsPreflight(
    new Request('https://example.supabase.co/functions/v1/approval-decision', {
      method: 'OPTIONS',
      headers: { Origin: 'http://127.0.0.1:4173' },
    }),
  );
  assert(preflightOk !== null, 'Preflight handled');
  assertEqual(preflightOk.status, 204, 'Allowed preflight returns 204');
  assertEqual(preflightOk.headers.get('Access-Control-Allow-Origin'), 'http://127.0.0.1:4173', 'ACAO echoed');

  const allowHeaders = (buildCorsHeaders(new Request('https://x', { headers: { Origin: 'http://localhost:5173' } })) as Record<string, string>)['Access-Control-Allow-Headers'];
  assert(allowHeaders.includes('authorization'), 'authorization allowed');
  assert(allowHeaders.includes('apikey'), 'apikey allowed');
  assert(allowHeaders.includes('content-type'), 'content-type allowed');
  assert(allowHeaders.includes('x-correlation-id'), 'x-correlation-id allowed');

  const preflightDenied = handleCorsPreflight(
    new Request('https://example.supabase.co/functions/v1/approval-decision', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example.com' },
    }),
  );
  assertEqual(preflightDenied?.status, 403, 'Untrusted origin returns 403');
  Deno.env.delete('ALLOWED_ORIGINS');
  Deno.env.delete('APP_ORIGIN');
});
