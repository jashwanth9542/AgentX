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
    | 'partially_completed'
    | 'cancelled';
  summary: string;
  openUrls?: Array<{ url: string; domain?: string }>;
  approvalId?: string;
  model?: string;
  totalTokens?: number;
  deduplicated?: boolean;
}

export interface BackendErrorResponse {
  error: string;
  code?: string;
  details?: Record<string, unknown>;
}

async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function callEdgeFunction<TResponse>(
  functionName: string,
  body?: unknown,
  method: 'GET' | 'POST' = 'POST'
): Promise<{ ok: true; data: TResponse } | { ok: false; status: number; error: string; code?: string }> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      status: 503,
      error: 'Supabase is not configured. Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY.',
      code: 'SUPABASE_NOT_CONFIGURED',
    };
  }

  const token = await getAccessToken();
  if (!token) {
    return {
      ok: false,
      status: 401,
      error: 'Please sign in to use live cloud backend features.',
      code: 'UNAUTHENTICATED',
    };
  }

  try {
    const resp = await fetch(`${SUPABASE_URL}/functions/v1/${functionName}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
      },
      body: method === 'POST' && body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = (await resp.json().catch(() => ({}))) as TResponse & Partial<BackendErrorResponse>;
    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status,
        error: json.error || `Request failed (${resp.status})`,
        code: json.code,
      };
    }
    return { ok: true, data: json };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Network error calling Edge Function.',
      code: 'NETWORK_ERROR',
    };
  }
}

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
  return callEdgeFunction<{ status: string; taskId?: string }>('agent-cancel', params, 'POST');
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
  return callEdgeFunction<{ status: string; output?: Record<string, unknown> }>(
    'agent-resume',
    { approvalId },
    'POST'
  );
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
  relevanceLanguage?: 'en' | 'te' | 'hi';
}) {
  return callEdgeFunction<{
    query: string;
    selectedVideo?: { videoId?: string; title?: string; url?: string };
    videos: Array<{ videoId?: string; title?: string; url?: string }>;
    searchFallbackUrl?: string;
  }>('youtube-search', params, 'POST');
}

export function manageReminderBackend(
  action: 'create' | 'complete' | 'snooze' | 'cancel' | 'delete',
  payload: Record<string, unknown>
) {
  return callEdgeFunction('reminder-manage', { action, ...payload }, 'POST');
}

export function manageAutomationBackend(
  action: 'create' | 'update' | 'duplicate' | 'pause' | 'resume' | 'delete' | 'run_now' | 'list_runs',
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

export function analyzeDocumentBackend(documentIds: string[], query: string) {
  return callEdgeFunction('document-analysis', { documentIds, query, maxChunks: 8 }, 'POST');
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
