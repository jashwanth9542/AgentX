/**
 * Cross-application execution regression tests (Deno 2.x).
 * Exercises the actual Edge Function modules directly without network calls,
 * Docker, database mutations, or paid services.
 *
 * Run with:
 *   deno test --allow-env supabase/functions/_shared/ai/cross_app_regression_test.ts
 */

import {
  classifyProviderFailure,
  computeBackoffMs,
  parseRetryAfterMs,
  sanitizeToolResultForGemini,
} from '../diagnostics.ts';
import { callGeminiWithTools, normalizeConversationHistory } from './gemini.ts';
import { buildPartialSuccessFallback, runWithTimeout, type ToolExecutionRecord } from './orchestrator.ts';
import { classifyTokenRefreshFailure, googleFetch } from '../providers/google.ts';
import { getAvailableTools } from '../tools/registry.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

function assertEqual<T>(actual: T, expected: T, msg: string): void {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${msg} (expected=${JSON.stringify(expected)}, actual=${JSON.stringify(actual)})`);
  }
}

function jsonResp(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

Deno.test('googleFetch executes GET without recursion and retries transient 503 once', async () => {
  let calls = 0;
  const delays: number[] = [];
  const res = await googleFetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages',
    { method: 'GET' },
    {
      correlationId: 'test-corr-gmail-retry',
      provider: 'gmail',
      maxGetRetries: 1,
      fetchImpl: () => {
        calls++;
        if (calls === 1) {
          return Promise.resolve(jsonResp({ error: 'backendError' }, 503, { 'retry-after': '1' }));
        }
        return Promise.resolve(jsonResp({ messages: [{ id: 'm1' }] }, 200));
      },
      sleepImpl: (ms) => {
        delays.push(ms);
        return Promise.resolve();
      },
    },
  );
  assertEqual(res.status, 200, 'Expected retry to succeed with HTTP 200');
  assertEqual(calls, 2, 'Expected exactly 2 GET attempts');
  assertEqual(delays[0], 1000, 'Expected Retry-After: 1 to produce 1000ms delay');
});

Deno.test('googleFetch NEVER retries POST write actions on transient 503 (no duplicate execution)', async () => {
  let calls = 0;
  const res = await googleFetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    { method: 'POST', body: '{}' },
    {
      correlationId: 'test-corr-write-no-retry',
      provider: 'gmail',
      maxGetRetries: 2,
      fetchImpl: () => {
        calls++;
        return Promise.resolve(jsonResp({ error: 'unavailable' }, 503));
      },
      sleepImpl: () => Promise.resolve(),
    },
  );
  assertEqual(res.status, 503, 'Expected original 503 returned without retry');
  assertEqual(calls, 1, 'Write POST must execute strictly once');
});

Deno.test('Gmail + Calendar multi-tool response preserves thoughtSignature and tool ordering', async () => {
  Deno.env.set('GEMINI_API_KEY', 'test-dummy-key-never-sent');
  const tools = getAvailableTools(new Set(['gmail', 'google_calendar']));
  let capturedBody: Record<string, unknown> | null = null;

  const res = await callGeminiWithTools(
    {
      userMessages: [
        { role: 'user', parts: [{ text: 'Check my unread emails and today calendar' }] },
      ],
      tools,
      displayName: 'Alex',
      preferredLanguage: 'en',
      contextSummary: 'Connected providers: gmail, google_calendar',
    },
    {
      correlationId: 'test-corr-gmail-cal',
      fetchImpl: (_url, init) => {
        capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return Promise.resolve(
          jsonResp({
            candidates: [
              {
                content: {
                  parts: [
                    { text: 'Checking both apps', thought: true },
                    {
                      functionCall: { name: 'gmail__search', args: { query: 'is:unread' } },
                      thoughtSignature: 'sig-gmail-1',
                    },
                    {
                      functionCall: { name: 'calendar__listEvents', args: { maxResults: 5 } },
                      thoughtSignature: 'sig-cal-2',
                    },
                  ],
                },
              },
            ],
            usageMetadata: { totalTokenCount: 120 },
          }),
        );
      },
      sleepImpl: () => Promise.resolve(),
    },
  );

  assert(capturedBody !== null, 'Expected captured request body');
  assertEqual(res.functionCalls.length, 2, 'Expected 2 function calls');
  assertEqual(res.functionCalls[0].name, 'gmail.search', 'First call must stay gmail.search');
  assertEqual(res.functionCalls[0].thoughtSignature, 'sig-gmail-1', 'Thought signature preserved for Gmail');
  assertEqual(res.functionCalls[1].name, 'calendar.listEvents', 'Second call must stay calendar.listEvents');
  assertEqual(res.functionCalls[1].thoughtSignature, 'sig-cal-2', 'Thought signature preserved for Calendar');
  assertEqual(res.rawModelParts.length, 3, 'All rawModelParts including thought part must be preserved');
  assertEqual(res.text, '', 'Thought text must not leak into visible assistant text');
});

Deno.test('Gmail + Calendar + Drive combined tool responses serialize cleanly within bounds', async () => {
  const hugeList = Array.from({ length: 20 }, (_, i) => ({
    id: `doc-${i}`,
    name: `Project_File_${i}.pdf`,
    snippet: 'A'.repeat(1200),
    access_token: 'SECRET_MUST_BE_STRIPPED',
    note: undefined,
  }));
  const sanitized = sanitizeToolResultForGemini({ files: hugeList, ok: true });
  const serialized = JSON.stringify(sanitized);
  assert(serialized.length <= 6_000, `Expected bounded serialized size <= 6000, got ${serialized.length}`);
  assert(!serialized.includes('SECRET_MUST_BE_STRIPPED'), 'Sensitive token keys must be stripped');
  assert(!serialized.includes('undefined'), 'undefined values must be stripped');

  Deno.env.set('GEMINI_API_KEY', 'test-dummy-key-never-sent');
  const tools = getAvailableTools(new Set(['gmail', 'google_calendar', 'google_drive']));
  const res = await callGeminiWithTools(
    {
      userMessages: [
        { role: 'user', parts: [{ text: 'Check Gmail, Calendar, and Drive for project deadline' }] },
        {
          role: 'model',
          parts: [
            { functionCall: { name: 'gmail__search', args: { query: 'project' } }, thoughtSignature: 'sig-1' },
            { functionCall: { name: 'calendar__listEvents', args: {} }, thoughtSignature: 'sig-2' },
            { functionCall: { name: 'drive__search', args: { query: 'project' } }, thoughtSignature: 'sig-3' },
          ],
        },
        {
          role: 'user',
          parts: [
            { functionResponse: { name: 'gmail__search', response: { messages: [] } } },
            { functionResponse: { name: 'calendar__listEvents', response: { events: [] } } },
            { functionResponse: { name: 'drive__search', response: sanitized } },
          ],
        },
      ],
      tools,
      displayName: 'Alex',
      preferredLanguage: 'en',
      contextSummary: 'Connected providers: gmail, google_calendar, google_drive',
    },
    {
      correlationId: 'test-corr-3apps',
      fetchImpl: () =>
        Promise.resolve(
          jsonResp({
            candidates: [{ content: { parts: [{ text: 'Checked Gmail, Calendar, and Drive.' }] } }],
            usageMetadata: { totalTokenCount: 250 },
          }),
        ),
      sleepImpl: () => Promise.resolve(),
    },
  );
  assertEqual(res.text, 'Checked Gmail, Calendar, and Drive.', 'Expected combined summary response');
});

Deno.test('Temporary Gemini 503 retries with bounded backoff + jitter and succeeds', async () => {
  Deno.env.set('GEMINI_API_KEY', 'test-dummy-key-never-sent');
  let attempts = 0;
  const sleeps: number[] = [];

  const res = await callGeminiWithTools(
    {
      userMessages: [{ role: 'user', parts: [{ text: 'Summarize today' }] }],
      tools: [],
      displayName: 'Alex',
      preferredLanguage: 'en',
      contextSummary: 'None',
    },
    {
      correlationId: 'test-corr-gemini-503',
      deadlineMs: Date.now() + 20_000,
      maxRetries: 2,
      jitterFn: () => 0.5, // factor 1.0
      fetchImpl: () => {
        attempts++;
        if (attempts <= 2) {
          return Promise.resolve(jsonResp({ error: { message: 'overloaded' } }, 503));
        }
        return Promise.resolve(
          jsonResp({ candidates: [{ content: { parts: [{ text: 'Recovered!' }] } }] }),
        );
      },
      sleepImpl: (ms) => {
        sleeps.push(ms);
        return Promise.resolve();
      },
    },
  );

  assertEqual(res.text, 'Recovered!', 'Expected recovery after transient 503s');
  assertEqual(attempts, 3, 'Expected 1 initial + 2 retries');
  assertEqual(res.retryCount, 2, 'Expected retryCount=2');
  assertEqual(sleeps[0], 500, 'Expected exponential backoff step 1');
  assertEqual(sleeps[1], 1000, 'Expected exponential backoff step 2');
});

Deno.test('Gemini 429 hard quota exhaustion fails fast without retrying', async () => {
  Deno.env.set('GEMINI_API_KEY', 'test-dummy-key-never-sent');
  let attempts = 0;
  let thrown = '';

  try {
    await callGeminiWithTools(
      {
        userMessages: [{ role: 'user', parts: [{ text: 'Check email' }] }],
        tools: [],
        displayName: '',
        preferredLanguage: 'en',
        contextSummary: '',
      },
      {
        correlationId: 'test-corr-gemini-429-quota',
        deadlineMs: Date.now() + 20_000,
        maxRetries: 2,
        fetchImpl: () => {
          attempts++;
          return Promise.resolve(
            jsonResp(
              { error: { status: 'RESOURCE_EXHAUSTED', message: 'Daily quota exceeded for limit: 0' } },
              429,
            ),
          );
        },
        sleepImpl: () => Promise.resolve(),
      },
    );
  } catch (err) {
    thrown = err instanceof Error ? err.message : String(err);
  }

  assertEqual(thrown, 'GEMINI_QUOTA_EXCEEDED', 'Expected GEMINI_QUOTA_EXCEEDED');
  assertEqual(attempts, 1, 'Hard daily quota exhaustion must fail fast without retrying');
});

Deno.test('Gemini transient 429 with short Retry-After retries and succeeds within deadline', async () => {
  Deno.env.set('GEMINI_API_KEY', 'test-dummy-key-never-sent');
  let attempts = 0;
  const delays: number[] = [];

  const res = await callGeminiWithTools(
    {
      userMessages: [{ role: 'user', parts: [{ text: 'Hello' }] }],
      tools: [],
      displayName: '',
      preferredLanguage: 'en',
      contextSummary: '',
    },
    {
      correlationId: 'test-corr-gemini-429-rate',
      deadlineMs: Date.now() + 15_000,
      maxRetries: 1,
      fetchImpl: () => {
        attempts++;
        if (attempts === 1) {
          return Promise.resolve(
            jsonResp({ error: { message: 'Slow down' } }, 429, { 'retry-after': '1' }),
          );
        }
        return Promise.resolve(
          jsonResp({ candidates: [{ content: { parts: [{ text: 'OK after rate limit' }] } }] }),
        );
      },
      sleepImpl: (ms) => {
        delays.push(ms);
        return Promise.resolve();
      },
    },
  );
  assertEqual(attempts, 2, 'Expected single retry after short 429 Retry-After');
  assertEqual(delays[0], 1000, 'Expected Retry-After: 1 respected');
  assertEqual(res.text, 'OK after rate limit', 'Expected success after retry');
});

Deno.test('Error classification prevents false reconnect prompts for transient, quota, and internal errors', () => {
  const disconnected = classifyProviderFailure('google_drive', new Error('ACCOUNT_NOT_CONNECTED:drive.search'));
  assertEqual(disconnected.category, 'not_connected', 'Disconnected app category');
  assertEqual(disconnected.requiresReconnect, true, 'Disconnected app requires reconnect');

  const expired = classifyProviderFailure('gmail', new Error('GOOGLE_TOKEN_EXPIRED:400:invalid_grant'));
  assertEqual(expired.category, 'auth_expired', 'Revoked token category');
  assertEqual(expired.requiresReconnect, true, 'Revoked token genuinely requires reconnect');

  const transientRefresh = classifyProviderFailure('gmail', new Error('GOOGLE_TOKEN_REFRESH_TRANSIENT:503'));
  assertEqual(transientRefresh.category, 'transient_server', 'Transient refresh outage category');
  assertEqual(transientRefresh.requiresReconnect, false, 'Transient refresh outage MUST NOT request reconnect');
  assertEqual(transientRefresh.retryable, true, 'Transient refresh outage is retryable');

  const gmail503 = classifyProviderFailure('gmail', new Error('GMAIL_SEARCH_FAILED:503'));
  assertEqual(gmail503.category, 'transient_server', 'Gmail 503 category');
  assertEqual(gmail503.requiresReconnect, false, 'Gmail 503 MUST NOT request reconnect');

  const gmail429 = classifyProviderFailure('gmail', new Error('GMAIL_SEARCH_FAILED:429'));
  assertEqual(gmail429.category, 'rate_limited', 'Gmail 429 category');
  assertEqual(gmail429.requiresReconnect, false, 'Gmail 429 MUST NOT request reconnect');

  const stackBug = classifyProviderFailure('gmail', new RangeError('Maximum call stack size exceeded'));
  assertEqual(stackBug.category, 'internal_bug', 'RangeError classified as internal_bug');
  assertEqual(stackBug.requiresReconnect, false, 'Internal bug MUST NOT request reconnect');
});

Deno.test('Partial success fallback preserves succeeded tools and notes no false reconnect needed', () => {
  const succeeded: ToolExecutionRecord[] = [
    { toolId: 'calendar.listEvents', provider: 'google_calendar', ok: true, durationMs: 210, retryCount: 0 },
    { toolId: 'drive.search', provider: 'google_drive', ok: true, durationMs: 320, retryCount: 0 },
  ];
  const failed: ToolExecutionRecord[] = [
    {
      toolId: 'gmail.search',
      provider: 'gmail',
      ok: false,
      durationMs: 400,
      retryCount: 1,
      errorCategory: 'transient_server',
      requiresReconnect: false,
      safeError: 'gmail is temporarily unavailable (HTTP 503). Your connection is unchanged.',
    },
  ];
  const msg = buildPartialSuccessFallback(succeeded, failed, 'GEMINI_SERVER_ERROR');
  assert(msg.includes('calendar.listEvents'), 'Summary must include succeeded Calendar');
  assert(msg.includes('drive.search'), 'Summary must include succeeded Drive');
  assert(msg.includes('gmail.search'), 'Summary must report failed Gmail');
  assert(msg.includes('no reconnection needed'), 'Must explicitly avoid false reconnect message');
});

Deno.test('Conversation history normalization merges consecutive user turns and drops leading model turn', () => {
  const normalized = normalizeConversationHistory([
    { role: 'model', parts: [{ text: 'orphan greeting' }] },
    { role: 'user', parts: [{ text: 'first failed prompt' }] },
    { role: 'user', parts: [{ text: 'retried prompt' }] },
    { role: 'model', parts: [{ text: 'ok' }] },
  ]);
  assertEqual(normalized.length, 2, 'Expected [merged user, model]');
  assertEqual(normalized[0].role, 'user', 'History must start with user');
  assertEqual(normalized[0].parts.length, 2, 'Consecutive user turns must merge');
});

Deno.test('Token refresh classification: invalid_grant reconnects; invalid_client/unauthorized_client/generic 401 preserve account status', () => {
  // 1. invalid_grant -> genuinely mark expired + require user reconnect
  const grantDecision = classifyTokenRefreshFailure(400, 'invalid_grant');
  assertEqual(grantDecision.shouldMarkExpired, true, 'invalid_grant must mark account expired');
  assertEqual(grantDecision.classification, 'auth_expired', 'invalid_grant classification');
  const grantDiag = classifyProviderFailure('gmail', new Error(grantDecision.errorCode));
  assertEqual(grantDiag.requiresReconnect, true, 'invalid_grant must require reconnect');
  assertEqual(grantDiag.category, 'auth_expired', 'invalid_grant category');

  // 2. invalid_client (even with HTTP 401) -> app configuration error, preserve status, requiresReconnect=false
  const clientDecision = classifyTokenRefreshFailure(401, 'invalid_client');
  assertEqual(clientDecision.shouldMarkExpired, false, 'invalid_client MUST preserve account status');
  assertEqual(clientDecision.classification, 'app_config_error', 'invalid_client classification');
  const clientDiag = classifyProviderFailure('gmail', new Error(clientDecision.errorCode));
  assertEqual(clientDiag.requiresReconnect, false, 'invalid_client MUST return requiresReconnect=false');
  assertEqual(clientDiag.category, 'missing_credentials', 'invalid_client category');

  // 3. unauthorized_client (400 or 401) -> app configuration error, preserve status, requiresReconnect=false
  const unauthClientDecision = classifyTokenRefreshFailure(400, 'unauthorized_client');
  assertEqual(unauthClientDecision.shouldMarkExpired, false, 'unauthorized_client MUST preserve account status');
  assertEqual(unauthClientDecision.classification, 'app_config_error', 'unauthorized_client classification');
  const unauthClientDiag = classifyProviderFailure('google_calendar', new Error(unauthClientDecision.errorCode));
  assertEqual(unauthClientDiag.requiresReconnect, false, 'unauthorized_client MUST return requiresReconnect=false');
  assertEqual(unauthClientDiag.category, 'missing_credentials', 'unauthorized_client category');

  // 4. Generic HTTP 401 without invalid_grant -> MUST NOT mark account expired or force reconnect
  const generic401Decision = classifyTokenRefreshFailure(401, null);
  assertEqual(generic401Decision.shouldMarkExpired, false, 'Generic HTTP 401 MUST NOT mark account expired');
  assertEqual(generic401Decision.classification, 'unknown_refresh_error', 'Generic 401 classification');
  const generic401Diag = classifyProviderFailure('google_drive', new Error(generic401Decision.errorCode));
  assertEqual(generic401Diag.requiresReconnect, false, 'Generic refresh 401 MUST return requiresReconnect=false');

  // 5. Transient 503 during refresh -> preserve status, retryable=true, requiresReconnect=false
  const transient503 = classifyTokenRefreshFailure(503, null);
  assertEqual(transient503.shouldMarkExpired, false, '503 refresh MUST preserve account status');
  assertEqual(transient503.classification, 'transient_server', '503 refresh classification');
  const transient503Diag = classifyProviderFailure('gmail', new Error(transient503.errorCode));
  assertEqual(transient503Diag.requiresReconnect, false, '503 refresh MUST return requiresReconnect=false');
  assertEqual(transient503Diag.retryable, true, '503 refresh must be retryable');
});

Deno.test('parseRetryAfterMs, computeBackoffMs, and runWithTimeout respect bounds', async () => {
  assertEqual(parseRetryAfterMs('3', 10_000), 3000, 'Seconds Retry-After');
  assertEqual(parseRetryAfterMs('99', 5_000), 5000, 'Retry-After clamped to maxCapMs');
  assertEqual(parseRetryAfterMs(null), null, 'Null header returns null');
  const b0 = computeBackoffMs(0, 400, 4000, () => 0);
  const b1 = computeBackoffMs(0, 400, 4000, () => 1);
  assertEqual(b0, 300, 'Min jitter 0.75 * 400 = 300');
  assertEqual(b1, 500, 'Max jitter 1.25 * 400 = 500');

  let timedOut = false;
  try {
    await runWithTimeout(new Promise((r) => setTimeout(r, 2000)), 500, 'TEST');
  } catch (e) {
    timedOut = e instanceof Error && e.message === 'TEST_TIMEOUT';
  }
  assert(timedOut, 'Expected runWithTimeout to throw TEST_TIMEOUT');
});
