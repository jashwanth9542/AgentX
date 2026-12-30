import {
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
  isSupabaseConfigured,
  supabase,
} from './supabaseClient';

export type OAuthProviderId =
  | 'gmail'
  | 'google_calendar'
  | 'google_drive'
  | 'google_docs'
  | 'google_sheets'
  | 'google_tasks'
  | 'google_meet';

export interface BackendIntentResult {
  intent: string;
  normalizedCommand: string;
  originalCommand: string;
  target?: string | null;
  parameters: Record<string, unknown>;
  confidence: number;
  requiresClarification: boolean;
  clarificationQuestion?: string | null;
  executionLocation?: string;
  requiresApproval?: boolean;
  proposedSteps?: Array<{
    id: number;
    action: string;
    description: string;
    handler: string;
    parameters: Record<string, unknown>;
    afterSuccessOf: number | null;
    requiresApproval: boolean;
  }>;
  detectedLanguage?: string;
  correlationId?: string;
}

export interface AgentCommandRequest {
  command: string;
  conversationId?: string;
  selectedProviders?: string[];
  idempotencyKey?: string;
  inputSource?: 'text' | 'voice';
}

export interface AgentCommandResponse {
  taskId: string;
  conversationId: string;
  status:
    | 'completed'
    | 'waiting_for_approval'
    | 'waiting_for_credentials'
    | 'waiting_for_device'
    | 'partially_completed'
    | 'cancelled'
    | 'failed';
  summary: string;
  openUrls?: Array<{ url: string; domain?: string }>;
  approvalId?: string;
  model?: string;
  totalTokens?: number;
  deduplicated?: boolean;
  intent?: BackendIntentResult;
}

export interface BackendErrorDetails {
  correlationId?: string;
  errorCategory?: string;
  retryable?: boolean;
  nextAction?: string;
  durationMs?: number;
  requiresReconnect?: boolean;
  [key: string]: unknown;
}

export interface BackendErrorResponse {
  error: string;
  code?: string;
  details?: BackendErrorDetails;
}

export type EdgeFunctionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      status: number;
      error: string;
      code?: string;
      details?: BackendErrorDetails;
    };

function makeCorrelationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ax-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

async function refreshAccessTokenOnce(): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.refreshSession();
    if (error) return null;
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

function mapHttpErrorMessage(status: number, fallback: string, code?: string): string {
  if (fallback) return fallback;
  switch (status) {
    case 401:
      return 'Session expired. Please sign in again.';
    case 403:
      return code === 'ACCOUNT_SUSPENDED'
        ? 'Your account is currently suspended.'
        : 'Permission denied for this action.';
    case 409:
      return 'Conflict detected (stale revision or duplicate action). Please refresh and try again.';
    case 429:
      return 'Too many requests. Please wait a moment and try again.';
    case 500:
    case 502:
    case 503:
      return 'Backend service is temporarily unavailable. Please try again shortly.';
    default:
      return `Request failed (${status})`;
  }
}

export async function callEdgeFunction<TResponse>(
  functionName: string,
  body?: unknown,
  method: 'GET' | 'POST' = 'POST'
): Promise<EdgeFunctionResult<TResponse>> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      status: 503,
      error:
        'Supabase is not configured. Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY.',
      code: 'SUPABASE_NOT_CONFIGURED',
    };
  }

  let token = await getAccessToken();
  if (!token) {
    return {
      ok: false,
      status: 401,
      error: 'Please sign in to use live cloud backend features.',
      code: 'AUTH_REQUIRED',
    };
  }

  const correlationId = makeCorrelationId();

  const sendRequest = async (accessToken: string) =>
    fetch(`${SUPABASE_URL}/functions/v1/${functionName}`, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
        'X-Correlation-Id': correlationId,
      },
      body: method === 'POST' && body !== undefined ? JSON.stringify(body) : undefined,
    });

  try {
    let resp = await sendRequest(token);

    // Refresh session once and retry strictly once on HTTP 401
    if (resp.status === 401) {
      const refreshed = await refreshAccessTokenOnce();
      if (refreshed && refreshed !== token) {
        token = refreshed;
        resp = await sendRequest(token);
      }
    }

    const json = (await resp.json().catch(() => ({}))) as TResponse &
      Partial<BackendErrorResponse>;

    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status,
        error: mapHttpErrorMessage(resp.status, json.error ?? '', json.code),
        code: json.code,
        details: json.details,
      };
    }

    return { ok: true, data: json };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error:
        err instanceof Error
          ? `Network error: ${err.message}`
          : 'Network error calling Edge Function.',
      code: 'NETWORK_ERROR',
    };
  }
}

// ============================================================================
// Core Agent & Action Endpoints
// ============================================================================

export function invokeAgentCommand(req: AgentCommandRequest) {
  return callEdgeFunction<AgentCommandResponse>('agent-command', req, 'POST');
}

export function executeAgentTask(taskId: string) {
  return callEdgeFunction<{ taskId: string; status: string; summary: string }>(
    'agent-execute',
    { taskId },
    'POST'
  );
}

export function cancelAgentTask(params: { taskId?: string; cancelAll?: boolean }) {
  return callEdgeFunction<{ status: string; taskId?: string }>(
    'agent-cancel',
    params,
    'POST'
  );
}

export function submitApprovalDecision(params: {
  approvalId: string;
  decision: 'approve' | 'reject' | 'edit';
  remember?: boolean;
  editedPayload?: Record<string, unknown>;
  note?: string;
}) {
  return callEdgeFunction<{ status: string; approvalId: string }>(
    'approval-decision',
    params,
    'POST'
  );
}

export function resumeApprovedTask(approvalId: string) {
  return callEdgeFunction<{
    status: string;
    output?: Record<string, unknown>;
    summary?: string;
  }>('agent-resume', { approvalId }, 'POST');
}

export function startOAuthConnection(provider: OAuthProviderId, accountLabel?: string) {
  return callEdgeFunction<{
    authorizationUrl: string;
    provider: string;
    requestedScopes: string[];
  }>('oauth-start', { provider, accountLabel }, 'POST');
}

export function disconnectIntegration(connectedAccountId: string) {
  return callEdgeFunction<{ status: string; providerRevoked: boolean }>(
    'integration-disconnect',
    { connectedAccountId },
    'POST'
  );
}

export function searchYouTubeBackend(params: {
  query: string;
  maxResults?: number;
  position?: number;
  order?: 'relevance' | 'date' | 'viewCount';
  relevanceLanguage?: 'en' | 'te' | 'hi';
}) {
  return callEdgeFunction<{
    query: string;
    selectedVideo?: { videoId?: string; title?: string; url?: string; channelTitle?: string };
    videos: Array<{ videoId?: string; title?: string; url?: string; channelTitle?: string }>;
    searchFallbackUrl?: string;
    positionUnavailable?: boolean;
    cached?: boolean;
  }>('youtube-search', params, 'POST');
}

export function manageReminderBackend(
  action: 'create' | 'complete' | 'snooze' | 'cancel' | 'delete',
  payload: Record<string, unknown>
) {
  return callEdgeFunction('reminder-manage', { action, ...payload }, 'POST');
}

export function manageAutomationBackend(
  action:
    | 'create'
    | 'update'
    | 'duplicate'
    | 'pause'
    | 'resume'
    | 'delete'
    | 'run_now'
    | 'list_runs',
  payload: Record<string, unknown>
) {
  return callEdgeFunction('automation-manage', { action, ...payload }, 'POST');
}

export function dispatchNotificationBackend(
  action: 'mark_read' | 'mark_all' | 'archive' | 'delete',
  payload: Record<string, unknown>
) {
  return callEdgeFunction('notification-dispatch', { action, ...payload }, 'POST');
}

export function processFileBackend(documentId: string) {
  return callEdgeFunction<{ status: string; documentId: string; chunkCount?: number }>(
    'file-process',
    { documentId },
    'POST'
  );
}

export function analyzeDocumentBackend(documentIds: string[], query: string) {
  return callEdgeFunction<{
    excerpts?: Array<{ documentId: string; content: string; score?: number }>;
    summary?: string;
    untrustedDataNotice?: string;
  }>('document-analysis', { documentIds, query, maxChunks: 8 }, 'POST');
}

export function getSecuritySummaryBackend() {
  return callEdgeFunction<Record<string, unknown>>('security-summary', {}, 'POST');
}

export function exportUserDataBackend() {
  return callEdgeFunction<Record<string, unknown>>('data-export', {}, 'POST');
}

export function deleteAccountBackend(confirmation: 'DELETE MY ACCOUNT', reason?: string) {
  return callEdgeFunction<{ status: string }>(
    'account-delete',
    { confirmation, reason },
    'POST'
  );
}

export function getBillingSummaryBackend() {
  return callEdgeFunction<{
    billingEnabled: boolean;
    mode: string;
    allFeaturesUnlocked: boolean;
    requiresSubscription: boolean;
    activePlan: { plan_code: string; status: string };
  }>('billing-summary', undefined, 'GET');
}

// ============================================================================
// Unified Companion Edge Function (`POST /functions/v1/companion`)
// ============================================================================

export function companionIntent(command: string, conversationId?: string) {
  return callEdgeFunction<BackendIntentResult>(
    'companion',
    { op: 'intent', command, ...(conversationId ? { conversationId } : {}) },
    'POST'
  );
}

export interface CompanionResearchResult {
  query: string;
  researchStatus: 'verified' | 'partial' | 'unverified' | 'provider_unavailable' | 'blocked';
  cached: boolean;
  providerUsed: string;
  results: Array<{
    title: string;
    url: string;
    domain: string;
    description: string;
    source: string;
    retrievedAt: string;
    verificationStatus: string;
    officialWebsiteConfidence?: number;
    citations?: Array<{ title: string; url: string; domain: string }>;
  }>;
  note?: string;
  untrustedDataNotice?: string;
  requiredEnvVars?: string[];
  correlationId?: string;
}

export function companionResearch(
  query: string,
  options?: { maxResults?: number; bypassCache?: boolean }
) {
  return callEdgeFunction<CompanionResearchResult>(
    'companion',
    {
      op: 'research',
      query,
      maxResults: options?.maxResults ?? 8,
      bypassCache: options?.bypassCache ?? false,
    },
    'POST'
  );
}

export interface BackendMemoryItem {
  id: string;
  category: string;
  key: string;
  value: string;
  created_at?: string;
  updated_at?: string;
}

export function companionMemory(
  action: 'list' | 'search' | 'create' | 'update' | 'delete' | 'clear_all',
  payload: Record<string, unknown> = {}
) {
  return callEdgeFunction<{
    memories?: BackendMemoryItem[];
    memory?: BackendMemoryItem;
    deletedCount?: number;
    cleared?: boolean;
  }>('companion', { op: 'memory', action, ...payload }, 'POST');
}

export interface BackendUserPreferences {
  language?: 'en' | 'te' | 'hi';
  assistantName?: string;
  wakeWordAliases?: string[];
  speakingSpeed?: number;
  explanationComplexity?: 'simple' | 'standard' | 'detailed';
  largeText?: boolean;
  highContrast?: boolean;
  handsFree?: boolean;
  screenReader?: boolean;
  preferredVoiceId?: string | null;
  userMode?: 'student' | 'parent' | 'senior' | 'everyday';
  communicationStyle?: string;
}

export function companionPreferencesGet() {
  return callEdgeFunction<{ revision: number; preferences: BackendUserPreferences }>(
    'companion',
    { op: 'preferences', action: 'get' },
    'POST'
  );
}

export function companionPreferencesUpdate(
  revision: number,
  preferences: BackendUserPreferences
) {
  return callEdgeFunction<{ revision: number; preferences: BackendUserPreferences }>(
    'companion',
    { op: 'preferences', action: 'update', revision, preferences },
    'POST'
  );
}

export interface BackendRoutine {
  id: string;
  name: string;
  slug?: string;
  trigger_phrase?: string;
  description?: string;
  enabled: boolean;
  steps: Array<Record<string, unknown>>;
  is_template?: boolean;
}

export function companionRoutines(
  action:
    | 'templates'
    | 'list'
    | 'create'
    | 'update'
    | 'delete'
    | 'enable'
    | 'disable'
    | 'rename'
    | 'duplicate'
    | 'preview'
    | 'execute'
    | 'cancel',
  payload: Record<string, unknown> = {}
) {
  return callEdgeFunction<{
    templates?: BackendRoutine[];
    routines?: BackendRoutine[];
    routine?: BackendRoutine;
    status?: string;
    plan?: Record<string, unknown>;
    approvalId?: string;
    summary?: string;
  }>('companion', { op: 'routines', action, ...payload }, 'POST');
}

export function companionSync(params: {
  updatedSince?: string;
  limit?: number;
  conversationId?: string;
  entities?: string[];
}) {
  return callEdgeFunction<{
    serverTime: string;
    conversations?: unknown[];
    messages?: unknown[];
    tasks?: unknown[];
    approvals?: unknown[];
    reminders?: unknown[];
    notifications?: unknown[];
    memories?: BackendMemoryItem[];
    preferences?: { revision: number; preferences: BackendUserPreferences };
    routines?: BackendRoutine[];
  }>('companion', { op: 'sync', ...params }, 'POST');
}

export function companionDeviceRegister(params: {
  deviceName: string;
  platform: 'desktop_windows' | 'web' | 'android';
  capabilities: string[];
}) {
  return callEdgeFunction<{ device: { id: string; device_name: string; platform: string } }>(
    'companion',
    { op: 'device_register', ...params },
    'POST'
  );
}

export function companionDeviceList() {
  return callEdgeFunction<{
    devices: Array<{
      id: string;
      device_name: string;
      platform: string;
      capabilities: string[];
      last_active_at?: string;
      revoked_at?: string | null;
    }>;
  }>('companion', { op: 'device_list' }, 'POST');
}

export function companionDeviceRevoke(deviceId: string) {
  return callEdgeFunction<{ revoked: boolean }>(
    'companion',
    { op: 'device_revoke', deviceId },
    'POST'
  );
}

export function companionDeviceActionCreate(params: {
  deviceId: string;
  actionType: string;
  parameters: Record<string, unknown>;
  ttlSeconds?: number;
}) {
  return callEdgeFunction<{
    action: { id: string; status: string; action_type: string };
    approvalId?: string;
  }>('companion', { op: 'device_action_create', ...params }, 'POST');
}

export function companionDeviceActionPoll(deviceId: string) {
  return callEdgeFunction<{
    actions: Array<{
      id: string;
      action_type: string;
      parameters: Record<string, unknown>;
      status: string;
      expires_at?: string;
    }>;
  }>('companion', { op: 'device_action_poll', deviceId }, 'POST');
}

export function companionDeviceActionResult(params: {
  deviceId: string;
  actionId: string;
  outcome: 'completed' | 'failed';
  result?: Record<string, unknown>;
  errorMessage?: string;
}) {
  return callEdgeFunction<{ status: string }>(
    'companion',
    { op: 'device_action_result', ...params },
    'POST'
  );
}

export function companionDeviceActionCancel(actionId: string) {
  return callEdgeFunction<{ status: string }>(
    'companion',
    { op: 'device_action_cancel', actionId },
    'POST'
  );
}

export function companionAssist(params: {
  consent: true;
  contextType: 'study' | 'coding' | 'browsing' | 'document' | 'scam_guard';
  requestedAction:
    | 'explain'
    | 'simplify'
    | 'revision_notes'
    | 'practice_questions'
    | 'step_by_step'
    | 'explain_code'
    | 'explain_error'
    | 'suggest_fix'
    | 'summarize'
    | 'extract_actions'
    | 'extract_deadlines'
    | 'translate'
    | 'scam_analysis'
    | 'read';
  selectedText: string;
  optionalDocumentId?: string;
  preferredLanguage?: 'en' | 'te' | 'hi';
  explanationLevel?: 'simple' | 'standard' | 'detailed';
}) {
  return callEdgeFunction<{
    status?: string;
    answer?: string;
    summary?: string;
    riskLevel?: string;
    indicators?: string[];
    untrustedDataNotice?: string;
  }>('companion', { op: 'assist', ...params }, 'POST');
}

export interface BackendExecutionPlan {
  id: string;
  status:
    | 'planning'
    | 'running'
    | 'waiting_for_approval'
    | 'waiting_for_credentials'
    | 'waiting_for_device'
    | 'completed'
    | 'partially_completed'
    | 'failed'
    | 'cancelled';
  command: string;
  steps: Array<{
    id: number | string;
    action: string;
    description: string;
    status: string;
    dependsOn?: Array<number | string>;
    afterSuccessOf?: number | string | null;
    requiresApproval?: boolean;
    error?: string;
  }>;
  summary?: string;
  approvalId?: string;
}

export function companionPlanCreate(command: string, taskId?: string) {
  return callEdgeFunction<{ plan: BackendExecutionPlan }>(
    'companion',
    { op: 'plan_create', command, ...(taskId ? { taskId } : {}) },
    'POST'
  );
}

export function companionPlanGet(planId: string) {
  return callEdgeFunction<{ plan: BackendExecutionPlan }>(
    'companion',
    { op: 'plan_get', planId },
    'POST'
  );
}

export function companionPlanCancel(planId: string) {
  return callEdgeFunction<{ status: string; plan?: BackendExecutionPlan }>(
    'companion',
    { op: 'plan_cancel', planId },
    'POST'
  );
}

export async function fetchUserTimelineData() {
  if (!supabase) return null;
  const [tasksRes, approvalsRes, notificationsRes, memoriesRes] = await Promise.all([
    supabase.from('tasks').select('*').order('created_at', { ascending: false }).limit(20),
    supabase.from('approvals').select('*').eq('status', 'pending').limit(10),
    supabase.from('notifications').select('*').is('read_at', null).limit(15),
    supabase.from('memories').select('*').order('created_at', { ascending: false }).limit(50),
  ]);
  return {
    tasks: tasksRes.data ?? [],
    pendingApprovals: approvalsRes.data ?? [],
    notifications: notificationsRes.data ?? [],
    memories: memoriesRes.data ?? [],
  };
}
