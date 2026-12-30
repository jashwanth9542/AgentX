import { getSupabaseAdmin } from '../supabaseAdmin.ts';
import { getAvailableTools, getToolDefinition } from '../tools/registry.ts';
import { createApprovalRecord, evaluatePermission } from '../permissions/engine.ts';
import {
  detectExplicitApprovalRequest,
  extractCalendarEventProposal,
  isConversationalApprovalReply,
  validateToolArgumentsForApproval,
} from '../permissions/approvalIntent.ts';
import { callGeminiWithTools } from './gemini.ts';
import {
  classifyProviderFailure,
  computeBackoffMs,
  logDiagnostic,
  sanitizeToolResultForGemini,
} from '../diagnostics.ts';
import {
  calendarCreateEvent,
  calendarDeleteEvent,
  calendarListEvents,
  calendarUpdateEvent,
  docsCreate,
  docsRead,
  driveCreateFolder,
  driveGetMetadata,
  driveReadExcerpt,
  driveSearch,
  getValidGoogleAccessToken,
  gmailCreateDraft,
  gmailRead,
  gmailSearch,
  gmailSend,
  sheetsAppend,
  sheetsRead,
  tasksCreate,
  tasksList,
} from '../providers/google.ts';
import {
  discordListChannels,
  discordSendMessage,
  githubCreateIssue,
  githubGetRecentActivity,
  githubListIssues,
  githubListRepositories,
  linkedinPublishApprovedPost,
  notionCreatePage,
  notionReadPage,
  notionSearch,
  outlookCreateDraft,
  outlookListEvents,
  outlookSearchMail,
  slackListChannels,
  slackReadMessages,
  slackSendMessage,
  telegramSendNotification,
  whatsappSendApprovedTemplate,
} from '../providers/external.ts';
import { isSafePublicUrl } from '../validation.ts';

const MAX_ITERATIONS = 5;
const MAX_TOOL_CALLS = 8;
const TASK_DEADLINE_MS = 50_000;
const MIN_TOOL_BUDGET_MS = 1_500;

export interface ToolExecutionRecord {
  toolId: string;
  provider: string;
  ok: boolean;
  durationMs: number;
  retryCount: number;
  errorCategory?: string;
  requiresReconnect?: boolean;
  safeError?: string;
  httpStatus?: number | null;
}

export async function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label}_TIMEOUT`)), Math.max(500, timeoutMs));
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function buildPartialSuccessFallback(
  succeeded: ToolExecutionRecord[],
  failed: ToolExecutionRecord[],
  geminiErrorCode: string,
): string {
  const lines: string[] = [
    `I completed ${succeeded.length} requested action(s), but the AI summary service hit a temporary issue (${geminiErrorCode}).`,
  ];
  if (succeeded.length > 0) {
    lines.push('', `**Completed:** ${succeeded.map((t) => t.toolId).join(', ')}`);
  }
  if (failed.length > 0) {
    lines.push(
      '',
      '**Could not complete:**',
      ...failed.map(
        (t) =>
          `- **${t.toolId}**: ${t.safeError ?? t.errorCategory ?? 'temporary error'}${t.requiresReconnect ? ' (reconnection required)' : ' (no reconnection needed)'}`,
      ),
    );
  }
  lines.push('', 'Your completed results are saved in task activity. Please retry briefly for a full combined summary.');
  return lines.join('\n');
}

interface ConnectedAccountRow {
  id: string;
  provider: string;
  account_label: string;
  account_identity: string;
  is_default: boolean;
  status: string;
  granted_scopes: string[];
}

export async function executeTool(
  userId: string,
  toolId: string,
  args: Record<string, unknown>,
  connectedAccount: ConnectedAccountRow | null,
  options?: { correlationId?: string },
): Promise<Record<string, unknown>> {
  const admin = getSupabaseAdmin();

  if (toolId === 'security.listConnections') {
    const { data } = await admin
      .from('connected_accounts')
      .select('id, provider, account_label, account_identity, status, granted_scopes, last_used_at')
      .eq('user_id', userId);
    return { connections: data ?? [] };
  }

  if (toolId === 'security.listActivity') {
    const limit = Math.min(Number(args.limit ?? 15), 40);
    const { data } = await admin
      .from('audit_logs')
      .select('event_type, provider, summary, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);
    return { activity: data ?? [] };
  }

  if (toolId === 'memory.read') {
    const { data } = await admin
      .from('memories')
      .select('category, key, value, updated_at')
      .eq('user_id', userId)
      .limit(30);
    return { memories: data ?? [] };
  }

  if (toolId === 'memory.save') {
    const category = String(args.category ?? 'custom');
    const allowedCategories = new Set([
      'preferred_name',
      'language',
      'study_preferences',
      'academic_subjects',
      'working_hours',
      'communication_preferences',
      'frequent_apps',
      'project_context',
      'custom',
    ]);
    const safeCategory = allowedCategories.has(category) ? category : 'custom';
    const key = String(args.key ?? '').slice(0, 120).trim();
    const value = String(args.value ?? '').slice(0, 2000).trim();
    if (!key || !value) {
      return { saved: false, reason: 'Memory key and value cannot be empty.' };
    }
    if (/password|passcode|otp|one[- ]time[- ]code|token|secret|api[_-]?key|cvv|pin\s*(?:is|:)\s*\d{4,6}|card\s*number|bank\s*account|ifsc|upi\s*pin|sk-[a-z0-9]{16,}|aiza[0-9a-z_-]{20,}/i.test(`${key} ${value}`)) {
      return { saved: false, reason: 'Sensitive credentials cannot be stored in AI memory.' };
    }
    const { error } = await admin
      .from('memories')
      .insert({ user_id: userId, category: safeCategory, key, value });
    if (error) throw new Error('MEMORY_SAVE_FAILED');
    return { saved: true, category: safeCategory, key, value };
  }

  if (toolId === 'memory.delete') {
    if (args.deleteAll === true) {
      const { error } = await admin.from('memories').delete().eq('user_id', userId);
      if (error) throw new Error('MEMORY_DELETE_FAILED');
      return { deleted: 'all' };
    }
    const keyword = String(args.keyMatch ?? '').trim();
    if (!keyword) {
      return { deleted: 0, reason: 'Specify which memory to forget or ask to delete all.' };
    }
    const { data: rows } = await admin
      .from('memories')
      .select('id, category, key, value')
      .eq('user_id', userId);
    const lower = keyword.toLowerCase();
    const ids = (rows ?? [])
      .filter(
        (r) =>
          String(r.key).toLowerCase().includes(lower) ||
          String(r.category).toLowerCase().includes(lower) ||
          String(r.value).toLowerCase().includes(lower),
      )
      .map((r) => r.id as string);
    if (ids.length === 0) return { deleted: 0, reason: `No memories matched "${keyword}".` };
    await admin.from('memories').delete().in('id', ids).eq('user_id', userId);
    return { deleted: ids.length };
  }

  if (toolId === 'documents.list') {
    const { data } = await admin
      .from('documents')
      .select('id, file_name, mime_type, size_bytes, status, summary, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20);
    return { documents: data ?? [] };
  }

  if (toolId === 'documents.search') {
    const query = String(args.query ?? '').toLowerCase();
    const tokens = query.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
    const { data } = await admin
      .from('document_chunks')
      .select('document_id, chunk_index, content')
      .eq('user_id', userId)
      .limit(40);
    const matches = (data ?? [])
      .map((c) => {
        const lower = String(c.content ?? '').toLowerCase();
        const score = tokens.reduce((s, tok) => s + (lower.includes(tok) ? 1 : 0), 0);
        return { ...c, score };
      })
      .filter((c) => c.score > 0 || tokens.length === 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
    return { excerpts: matches.map((m) => ({ documentId: m.document_id, chunkIndex: m.chunk_index, content: String(m.content).slice(0, 1200) })) };
  }

  if (toolId === 'reminders.create') {
    const title = String(args.title ?? '').trim().slice(0, 200);
    const remindAt = String(args.remindAt ?? '');
    if (!title || !remindAt || Number.isNaN(new Date(remindAt).getTime())) {
      return { created: false, reason: 'Valid reminder title and future ISO timestamp required.' };
    }
    const { data, error } = await admin
      .from('reminders')
      .insert({
        user_id: userId,
        title,
        remind_at: new Date(remindAt).toISOString(),
        recurrence: String(args.recurrence ?? 'none'),
        status: 'scheduled',
      })
      .select('id, title, remind_at, status')
      .single();
    if (error) return { created: false, reason: 'Reminders backend migration pending activation.' };
    return { created: true, reminder: data };
  }

  if (toolId === 'notifications.list') {
    const { data } = await admin
      .from('notifications')
      .select('id, category, title, body, read_at, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(15);
    return { notifications: data ?? [] };
  }

  if (toolId === 'notifications.markRead') {
    if (args.markAll === true) {
      await admin.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId).is('read_at', null);
      return { markedAll: true };
    }
    const id = String(args.notificationId ?? '');
    if (!id) return { marked: false, reason: 'notificationId required.' };
    await admin.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id).eq('user_id', userId);
    return { marked: true, notificationId: id };
  }

  if (toolId === 'browser.openWebsite') {
    const check = isSafePublicUrl(String(args.target ?? ''));
    if (!check.ok || !check.url || !check.domain) {
      return {
        allowed: false,
        status: 'FAILED',
        openedInBrowser: false,
        reason: check.reason ?? 'Destination rejected by URL security policy.',
      };
    }
    return {
      allowed: true,
      status: 'ACTION_READY',
      openedInBrowser: false,
      url: check.url,
      domain: check.domain,
      actionRequired: 'client_user_click_or_gesture',
      instruction:
        'A validated navigation link is ready for the client browser. The website has NOT been opened yet. Do NOT claim that you opened it; tell the user their link is ready to click below.',
    };
  }

  if (!connectedAccount) {
    throw new Error(`ACCOUNT_NOT_CONNECTED:${toolId}`);
  }

  if (
    toolId.startsWith('gmail.') ||
    toolId.startsWith('calendar.') ||
    toolId.startsWith('drive.') ||
    toolId.startsWith('docs.') ||
    toolId.startsWith('sheets.') ||
    toolId.startsWith('tasks.') ||
    toolId === 'meet.create'
  ) {
    const token = await getValidGoogleAccessToken(userId, connectedAccount.id, {
      correlationId: options?.correlationId,
      provider: toolId.split('.')[0],
    });

    let googleResult: Record<string, unknown> | null = null;
    if (toolId === 'gmail.search') {
      googleResult = await gmailSearch(token, String(args.query ?? ''), Number(args.maxResults ?? 8));
    } else if (toolId === 'gmail.read') {
      googleResult = await gmailRead(token, String(args.messageId ?? ''));
    } else if (toolId === 'gmail.createDraft') {
      googleResult = await gmailCreateDraft(token, String(args.to ?? ''), String(args.subject ?? ''), String(args.body ?? ''));
    } else if (toolId === 'gmail.send') {
      googleResult = await gmailSend(token, String(args.to ?? ''), String(args.subject ?? ''), String(args.body ?? ''));
    } else if (toolId === 'calendar.listEvents') {
      googleResult = await calendarListEvents(
        token,
        args.timeMin ? String(args.timeMin) : undefined,
        args.timeMax ? String(args.timeMax) : undefined,
        Number(args.maxResults ?? 15),
      );
    } else if (toolId === 'calendar.createEvent') {
      googleResult = await calendarCreateEvent(token, {
        summary: String(args.summary ?? 'AgentX event'),
        description: args.description ? String(args.description) : undefined,
        start: String(args.start),
        end: String(args.end),
        timezone: args.timezone ? String(args.timezone) : 'Asia/Kolkata',
        createMeetLink: Boolean(args.createMeetLink),
      });
    } else if (toolId === 'calendar.updateEvent') {
      googleResult = await calendarUpdateEvent(token, String(args.eventId ?? ''), {
        summary: args.summary ? String(args.summary) : undefined,
        description: args.description !== undefined ? String(args.description) : undefined,
        start: args.start ? String(args.start) : undefined,
        end: args.end ? String(args.end) : undefined,
        timezone: args.timezone ? String(args.timezone) : 'Asia/Kolkata',
      });
    } else if (toolId === 'calendar.deleteEvent') {
      googleResult = await calendarDeleteEvent(token, String(args.eventId ?? ''));
    } else if (toolId === 'meet.create') {
      googleResult = await calendarCreateEvent(token, {
        summary: String(args.summary ?? 'AgentX Meeting'),
        description: args.description ? String(args.description) : undefined,
        start: String(args.start),
        end: String(args.end),
        timezone: args.timezone ? String(args.timezone) : 'Asia/Kolkata',
        createMeetLink: true,
      });
    } else if (toolId === 'drive.search') {
      googleResult = await driveSearch(token, String(args.query ?? ''), Number(args.pageSize ?? 10));
    } else if (toolId === 'drive.getMetadata') {
      googleResult = (await driveGetMetadata(token, String(args.fileId ?? ''))) as Record<string, unknown>;
    } else if (toolId === 'drive.read') {
      googleResult = (await driveReadExcerpt(token, String(args.fileId ?? ''))) as Record<string, unknown>;
    } else if (toolId === 'drive.createFolder') {
      googleResult = (await driveCreateFolder(
        token,
        String(args.name ?? 'AgentX Folder'),
        args.parentId ? String(args.parentId) : undefined,
      )) as Record<string, unknown>;
    } else if (toolId === 'docs.read') {
      googleResult = (await docsRead(token, String(args.documentId ?? ''))) as Record<string, unknown>;
    } else if (toolId === 'docs.create') {
      googleResult = (await docsCreate(token, String(args.title ?? 'AgentX Notes'))) as Record<string, unknown>;
    } else if (toolId === 'sheets.read') {
      googleResult = (await sheetsRead(
        token,
        String(args.spreadsheetId ?? ''),
        args.range ? String(args.range) : 'A1:Z30',
      )) as Record<string, unknown>;
    } else if (toolId === 'sheets.append') {
      googleResult = (await sheetsAppend(
        token,
        String(args.spreadsheetId ?? ''),
        String(args.range ?? 'A1'),
        Array.isArray(args.values) ? (args.values as unknown[][]) : [],
      )) as Record<string, unknown>;
    } else if (toolId === 'tasks.list') {
      googleResult = await tasksList(token);
    } else if (toolId === 'tasks.create') {
      googleResult = await tasksCreate(
        token,
        String(args.title ?? 'AgentX Task'),
        args.notes ? String(args.notes) : undefined,
        args.due ? String(args.due) : undefined,
      );
    }

    if (googleResult !== null) {
      // Record last_used_at ONLY after a genuinely successful Google API response.
      await admin
        .from('connected_accounts')
        .update({ last_used_at: new Date().toISOString(), last_error: null })
        .eq('id', connectedAccount.id);
      return googleResult;
    }
  }

  if (toolId === 'github.listRepositories') {
    return githubListRepositories(userId, connectedAccount.id, Number(args.perPage ?? 10));
  }
  if (toolId === 'github.listIssues') {
    return githubListIssues(userId, connectedAccount.id, String(args.repo ?? ''), (args.state as 'open' | 'closed' | 'all') ?? 'open');
  }
  if (toolId === 'github.getRecentActivity') {
    return githubGetRecentActivity(userId, connectedAccount.id, String(args.repo ?? ''));
  }
  if (toolId === 'github.createIssue') {
    return githubCreateIssue(userId, connectedAccount.id, String(args.repo ?? ''), String(args.title ?? ''), String(args.body ?? ''));
  }
  if (toolId === 'notion.search') {
    return notionSearch(userId, connectedAccount.id, String(args.query ?? ''));
  }
  if (toolId === 'notion.readPage') {
    return notionReadPage(userId, connectedAccount.id, String(args.pageId ?? ''));
  }
  if (toolId === 'notion.createPage') {
    return notionCreatePage(userId, connectedAccount.id, String(args.parentPageId ?? ''), String(args.title ?? ''), String(args.content ?? ''));
  }
  if (toolId === 'slack.listChannels') {
    return slackListChannels(userId, connectedAccount.id);
  }
  if (toolId === 'slack.readMessages') {
    return slackReadMessages(userId, connectedAccount.id, String(args.channel ?? ''), Number(args.limit ?? 20));
  }
  if (toolId === 'slack.sendMessage') {
    return slackSendMessage(userId, connectedAccount.id, String(args.channel ?? ''), String(args.text ?? ''));
  }
  if (toolId === 'telegram.sendNotification') {
    return telegramSendNotification(String(args.chatId ?? ''), String(args.text ?? ''));
  }
  if (toolId === 'discord.listChannels') {
    return discordListChannels(String(args.guildId ?? ''));
  }
  if (toolId === 'discord.sendMessage') {
    return discordSendMessage(String(args.channelId ?? ''), String(args.content ?? ''));
  }
  if (toolId === 'outlook.searchMail') {
    return outlookSearchMail(userId, connectedAccount.id, String(args.query ?? ''), Number(args.top ?? 10));
  }
  if (toolId === 'outlook.listEvents') {
    return outlookListEvents(userId, connectedAccount.id, String(args.startIso ?? ''), String(args.endIso ?? ''));
  }
  if (toolId === 'outlook.createDraft') {
    return outlookCreateDraft(userId, connectedAccount.id, String(args.to ?? ''), String(args.subject ?? ''), String(args.body ?? ''));
  }
  if (toolId === 'whatsapp.sendApprovedMessage') {
    return whatsappSendApprovedTemplate(String(args.toPhoneE164 ?? ''), String(args.templateName ?? ''), String(args.languageCode ?? 'en_US'));
  }
  if (toolId === 'linkedin.publishPost') {
    return linkedinPublishApprovedPost(userId, connectedAccount.id, String(args.authorUrn ?? ''), String(args.text ?? ''));
  }

  throw new Error(`UNKNOWN_TOOL:${toolId}`);
}

export async function runAgentTask(params: {
  userId: string;
  taskId: string;
  conversationId: string;
  command: string;
  selectedProviders?: string[];
  correlationId?: string;
}) {
  const admin = getSupabaseAdmin();
  const correlationId = params.correlationId ?? crypto.randomUUID();
  const runStartedAt = Date.now();
  const deadlineMs = runStartedAt + TASK_DEADLINE_MS;

  const updateTask = async (patch: Record<string, unknown>) => {
    await admin.from('tasks').update(patch).eq('id', params.taskId).eq('user_id', params.userId);
  };

  logDiagnostic({
    correlationId,
    provider: 'agentx',
    stage: 'task_start',
    ok: true,
  });

  await updateTask({ status: 'understanding', started_at: new Date().toISOString() });

  // Load user profile, preferences, connected accounts, memories, and recent conversation history
  const [{ data: profile }, { data: prefs }, { data: accounts }, { data: memories }, { data: history }] =
    await Promise.all([
      admin.from('profiles').select('display_name, purpose, timezone').eq('id', params.userId).maybeSingle(),
      admin.from('user_preferences').select('language, memory_enabled').eq('user_id', params.userId).maybeSingle(),
      admin
        .from('connected_accounts')
        .select('id, provider, account_label, account_identity, is_default, status, granted_scopes')
        .eq('user_id', params.userId)
        .eq('status', 'connected'),
      admin.from('memories').select('category, key, value').eq('user_id', params.userId).limit(20),
      admin
        .from('messages')
        .select('role, content')
        .eq('conversation_id', params.conversationId)
        .eq('user_id', params.userId)
        .order('created_at', { ascending: false })
        .limit(11),
    ]);

  const connectedRows = (accounts ?? []) as ConnectedAccountRow[];
  const filteredAccounts =
    params.selectedProviders && params.selectedProviders.length > 0
      ? connectedRows.filter((a) => params.selectedProviders!.includes(a.provider))
      : connectedRows;

  const connectedProviderSet = new Set(filteredAccounts.map((a) => a.provider));
  const tools = getAvailableTools(connectedProviderSet);

  const displayName = String(profile?.display_name ?? '').trim();
  const preferredLanguage = String(prefs?.language ?? 'en');

  // Relevance-scored, token-budgeted memory selection (max 6 entries, max 1200 chars)
  const qTokens = new Set(
    params.command
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3),
  );
  const relevantMemories =
    prefs?.memory_enabled !== false && memories && memories.length > 0
      ? memories
          .map((m) => {
            const hay = `${m.category} ${m.key} ${m.value}`.toLowerCase();
            let score = m.category === 'preferred_name' || m.category === 'language' ? 2 : 0;
            for (const tok of qTokens) if (hay.includes(tok)) score += 3;
            return { m, score };
          })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 6)
          .map((x) => x.m)
      : [];

  let memLine = 'Saved user memories: none relevant or memory disabled';
  if (relevantMemories.length > 0) {
    let chars = 0;
    const kept: string[] = [];
    for (const m of relevantMemories) {
      const part = `[${m.category}] ${m.key}: ${m.value}`;
      if (chars + part.length > 1200) break;
      kept.push(part);
      chars += part.length;
    }
    if (kept.length > 0) memLine = `Relevant user memories: ${kept.join('; ')}`;
  }

  const contextSummary = [
    `User timezone: ${profile?.timezone ?? 'Asia/Kolkata'}`,
    profile?.purpose ? `User role/purpose: ${profile.purpose}` : '',
    `Connected providers: ${connectedRows.length > 0 ? connectedRows.map((a) => `${a.provider} (${a.account_label})`).join(', ') : 'None connected yet'}`,
    `Current UTC time: ${new Date().toISOString()}`,
    memLine,
  ]
    .filter(Boolean)
    .join('\n');

  // Include prior conversation turns (chronological) excluding the latest saved duplicate user prompt
  const priorTurns = (history ?? [])
    .slice(1)
    .reverse()
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({
      role: (m.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
      parts: [{ text: String(m.content).slice(0, 2500) }],
    }));

  const modelContents: Array<{ role: 'user' | 'model'; parts: unknown[] }> = [
    ...priorTurns,
    { role: 'user', parts: [{ text: params.command }] },
  ];

  let totalTokens = 0;
  let toolCallsMade = 0;
  let stepOrder = 1;
  const openUrls: Array<{ url: string; domain: string }> = [];
  const usedProviders = new Set<string>();
  const toolOutcomes: ToolExecutionRecord[] = [];
  const reconnectRequiredProviders = new Set<string>();
  const explicitApprovalRequested = detectExplicitApprovalRequest(params.command);
  const conversationalApprovalReply = isConversationalApprovalReply(params.command);
  const userTimezone = String(profile?.timezone ?? 'Asia/Kolkata');

  await updateTask({ status: 'planning' });

  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    // Check cancellation before each planning step
    const { data: currentTask } = await admin
      .from('tasks')
      .select('status')
      .eq('id', params.taskId)
      .maybeSingle();
    if (currentTask?.status === 'cancelled') {
      return { status: 'cancelled', summary: 'Task cancelled by user.', correlationId };
    }

    let aiRes;
    try {
      aiRes = await callGeminiWithTools(
        {
          userMessages: modelContents,
          tools,
          displayName,
          preferredLanguage,
          contextSummary,
        },
        {
          correlationId,
          deadlineMs,
          iteration,
        },
      );
    } catch (geminiErr) {
      const geminiCode = geminiErr instanceof Error ? geminiErr.message : 'GEMINI_SERVER_ERROR';
      const succeeded = toolOutcomes.filter((t) => t.ok);
      const failed = toolOutcomes.filter((t) => !t.ok);
      // Partial-success safeguard: never discard already-completed tool results behind HTTP 502.
      if (succeeded.length > 0) {
        const partialMsg = buildPartialSuccessFallback(succeeded, failed, geminiCode);
        await admin.from('messages').insert({
          conversation_id: params.conversationId,
          user_id: params.userId,
          role: 'assistant',
          content: partialMsg,
          task_id: params.taskId,
          metadata: {
            openUrls,
            providers: Array.from(usedProviders),
            correlationId,
            partialSuccess: true,
            succeededTools: succeeded.map((t) => t.toolId),
            failedTools: failed.map((t) => ({
              toolId: t.toolId,
              provider: t.provider,
              errorCategory: t.errorCategory,
              requiresReconnect: Boolean(t.requiresReconnect),
            })),
          },
        });
        await updateTask({
          status: 'partially_completed',
          summary: partialMsg,
          error_message: geminiCode,
          token_usage: totalTokens,
          provider_refs: Array.from(usedProviders),
          result: {
            openUrls,
            correlationId,
            partialSuccess: true,
            succeededTools: succeeded.map((t) => t.toolId),
            failedTools: failed,
            reconnectRequiredProviders: Array.from(reconnectRequiredProviders),
          },
          completed_at: new Date().toISOString(),
        });
        logDiagnostic({
          correlationId,
          provider: 'gemini',
          stage: 'task_partial_fallback',
          errorCategory: geminiCode === 'GEMINI_QUOTA_EXCEEDED' ? 'quota_exceeded' : 'transient_server',
          durationMs: Date.now() - runStartedAt,
          iteration,
          ok: false,
        });
        return {
          status: 'partially_completed',
          summary: partialMsg,
          openUrls,
          partialSuccess: true,
          succeededTools: succeeded.map((t) => t.toolId),
          failedTools: failed.map((t) => ({
            toolId: t.toolId,
            provider: t.provider,
            errorCategory: t.errorCategory,
            requiresReconnect: Boolean(t.requiresReconnect),
          })),
          reconnectRequiredProviders: Array.from(reconnectRequiredProviders),
          correlationId,
          totalTokens,
        };
      }
      throw geminiErr;
    }
    totalTokens += aiRes.totalTokens;

    if (aiRes.functionCalls.length === 0) {
      // Deterministic safety net: if the user explicitly requested formal approval
      // for a sufficiently specified Google Calendar event and Gemini only replied
      // conversationally, create a genuine pending Approval Centre record WITHOUT
      // executing the external action.
      if (explicitApprovalRequested && toolCallsMade === 0 && !conversationalApprovalReply) {
        const proposal = extractCalendarEventProposal(params.command, new Date(), userTimezone);
        if (proposal.ok) {
          const calTool = getToolDefinition('calendar.createEvent');
          const calAccount =
            filteredAccounts.find((a) => a.provider === 'google_calendar' && a.is_default) ??
            filteredAccounts.find((a) => a.provider === 'google_calendar') ??
            null;

          if (calTool && calAccount) {
            const validation = validateToolArgumentsForApproval(calTool.id, proposal.args);
            if (validation.ok) {
              const { data: stepRow } = await admin
                .from('task_steps')
                .insert({
                  task_id: params.taskId,
                  user_id: params.userId,
                  step_order: stepOrder++,
                  title: `Executing ${calTool.id}`,
                  provider: calTool.provider,
                  connected_account_id: calAccount.id,
                  tool_id: calTool.id,
                  status: 'running',
                  started_at: new Date().toISOString(),
                })
                .select('id')
                .single();
              const stepId = (stepRow?.id as string | undefined) ?? null;

              const { approvalId } = await createApprovalRecord({
                userId: params.userId,
                taskId: params.taskId,
                taskStepId: stepId,
                tool: calTool,
                connectedAccountId: calAccount.id,
                title: `Approve ${calTool.id}: ${String(validation.normalizedArgs.summary)}`,
                description: `Create Google Calendar event "${String(validation.normalizedArgs.summary)}" from ${String(validation.normalizedArgs.start)} to ${String(validation.normalizedArgs.end)} (${String(validation.normalizedArgs.timezone)}). No event has been created yet.`,
                payload: validation.normalizedArgs,
              });

              if (stepId) {
                await admin
                  .from('task_steps')
                  .update({
                    status: 'waiting_approval',
                    result_summary: `Awaiting approval (${approvalId.slice(0, 8)})`,
                  })
                  .eq('id', stepId);
              }

              const waitMsg = [
                `I prepared the Google Calendar event proposal and **paused before creating it**:`,
                `- **Title:** ${String(validation.normalizedArgs.summary)}`,
                `- **Start:** ${String(validation.normalizedArgs.start)}`,
                `- **End:** ${String(validation.normalizedArgs.end)}`,
                `- **Timezone:** ${String(validation.normalizedArgs.timezone)}`,
                '',
                `A formal pending request is now waiting in the **Human Approval Centre** (\`/app/approvals\`). Please approve or reject it there. No event has been created yet.`,
              ].join('\n');

              await admin.from('messages').insert({
                conversation_id: params.conversationId,
                user_id: params.userId,
                role: 'assistant',
                content: waitMsg,
                task_id: params.taskId,
                metadata: { approvalId, toolId: calTool.id, correlationId, proposedPayload: validation.normalizedArgs },
              });
              await updateTask({
                status: 'waiting_for_approval',
                summary: waitMsg,
                token_usage: totalTokens,
                provider_refs: [calTool.provider],
              });
              logDiagnostic({
                correlationId,
                provider: calTool.provider,
                toolId: calTool.id,
                stage: 'approval_created_deterministic',
                durationMs: Date.now() - runStartedAt,
                iteration,
                ok: true,
              });
              return {
                status: 'waiting_for_approval',
                approvalId,
                summary: waitMsg,
                proposedPayload: validation.normalizedArgs,
                correlationId,
              };
            }
          } else if (calTool && !calAccount) {
            const notConnMsg =
              'Google Calendar is not currently connected. Please connect Google Calendar in **Connected Apps** before I can create a formal approval request for this event. No event was created.';
            await admin.from('messages').insert({
              conversation_id: params.conversationId,
              user_id: params.userId,
              role: 'assistant',
              content: notConnMsg,
              task_id: params.taskId,
              metadata: { correlationId, requiresReconnect: true, provider: 'google_calendar' },
            });
            await updateTask({
              status: 'waiting_for_credentials',
              summary: notConnMsg,
              token_usage: totalTokens,
              completed_at: new Date().toISOString(),
            });
            return {
              status: 'waiting_for_credentials',
              summary: notConnMsg,
              correlationId,
              reconnectRequiredProviders: ['google_calendar'],
            };
          }
        }
      }

      let finalText = aiRes.text || 'I processed your request, though no further actions were needed.';
      if (
        openUrls.length > 0 &&
        /\b(i(?:'ve| have)?\s+opened|opened\s+(?:it|youtube|google|github|the\s+(?:website|tab|page|link))|has been opened)\b/i.test(
          finalText,
        )
      ) {
        finalText = `Your link is ready (${openUrls.map((u) => u.domain).join(', ')}). Click the button below to open it in a new tab.`;
      }
      const succeeded = toolOutcomes.filter((t) => t.ok);
      const failed = toolOutcomes.filter((t) => !t.ok);
      const hasPartialFailure = succeeded.length > 0 && failed.length > 0;
      const finalStatus = hasPartialFailure ? 'partially_completed' : 'completed';

      await admin.from('messages').insert({
        conversation_id: params.conversationId,
        user_id: params.userId,
        role: 'assistant',
        content: finalText,
        task_id: params.taskId,
        metadata: {
          openUrls,
          providers: Array.from(usedProviders),
          correlationId,
          partialSuccess: hasPartialFailure,
          ...(failed.length > 0
            ? {
                failedTools: failed.map((t) => ({
                  toolId: t.toolId,
                  provider: t.provider,
                  errorCategory: t.errorCategory,
                  requiresReconnect: Boolean(t.requiresReconnect),
                })),
              }
            : {}),
        },
      });
      await updateTask({
        status: finalStatus,
        summary: finalText,
        token_usage: totalTokens,
        provider_refs: Array.from(usedProviders),
        result: {
          openUrls,
          correlationId,
          partialSuccess: hasPartialFailure,
          succeededTools: succeeded.map((t) => t.toolId),
          failedTools: failed,
          reconnectRequiredProviders: Array.from(reconnectRequiredProviders),
        },
        completed_at: new Date().toISOString(),
      });
      if (totalTokens > 0) {
        await admin.from('usage_records').insert({
          user_id: params.userId,
          metric: 'gemini_tokens',
          quantity: totalTokens,
          metadata: { model: aiRes.model, taskId: params.taskId },
        });
      }
      await admin.from('audit_logs').insert({
        user_id: params.userId,
        event_type: hasPartialFailure ? 'task_partially_completed' : 'task_completed',
        summary: `Completed task with ${succeeded.length} succeeded and ${failed.length} failed tool call(s).`,
        resource_ref: params.taskId,
      });
      logDiagnostic({
        correlationId,
        provider: 'agentx',
        stage: hasPartialFailure ? 'task_partially_completed' : 'task_completed',
        durationMs: Date.now() - runStartedAt,
        iteration,
        ok: true,
      });
      return {
        status: finalStatus,
        summary: finalText,
        openUrls,
        model: aiRes.model,
        totalTokens,
        correlationId,
        partialSuccess: hasPartialFailure,
        ...(reconnectRequiredProviders.size > 0
          ? { reconnectRequiredProviders: Array.from(reconnectRequiredProviders) }
          : {}),
      };
    }

    await updateTask({ status: 'running' });

    const fnResponseParts: unknown[] = [];

    for (const call of aiRes.functionCalls) {
      // Re-check cancellation before every individual tool call so emergency stop halts immediately
      const { data: liveTask } = await admin
        .from('tasks')
        .select('status')
        .eq('id', params.taskId)
        .maybeSingle();
      if (liveTask?.status === 'cancelled') {
        return { status: 'cancelled', summary: 'Task cancelled by user before next tool execution.', correlationId };
      }

      if (toolCallsMade >= MAX_TOOL_CALLS) {
        fnResponseParts.push({
          functionResponse: {
            name: call.name.replace(/\./g, '__'),
            response: { ok: false, error: 'Tool call limit reached for this task.', requiresReconnect: false },
          },
        });
        continue;
      }

      const toolDef = getToolDefinition(call.name);
      if (!toolDef) {
        fnResponseParts.push({
          functionResponse: {
            name: call.name.replace(/\./g, '__'),
            response: { ok: false, error: `Tool "${call.name}" is not registered.`, requiresReconnect: false },
          },
        });
        continue;
      }

      const matchingAccount =
        filteredAccounts.find((a) => a.provider === toolDef.provider && a.is_default) ??
        filteredAccounts.find((a) => a.provider === toolDef.provider) ??
        null;

      const { data: stepRow } = await admin
        .from('task_steps')
        .insert({
          task_id: params.taskId,
          user_id: params.userId,
          step_order: stepOrder++,
          title: `Executing ${toolDef.id}`,
          provider: toolDef.provider,
          connected_account_id: matchingAccount?.id ?? null,
          tool_id: toolDef.id,
          status: 'running',
          started_at: new Date().toISOString(),
        })
        .select('id')
        .single();

      const stepId = (stepRow?.id as string | undefined) ?? null;
      const perm = await evaluatePermission(params.userId, toolDef, matchingAccount?.id ?? null, call.args, {
        requireFreshApproval: explicitApprovalRequested,
      });

      if (perm.outcome === 'deny') {
        if (stepId) {
          await admin
            .from('task_steps')
            .update({ status: 'skipped', result_summary: perm.reason, completed_at: new Date().toISOString() })
            .eq('id', stepId);
        }
        fnResponseParts.push({
          functionResponse: {
            name: call.name.replace(/\./g, '__'),
            response: { ok: false, denied: true, reason: perm.reason, requiresReconnect: false },
          },
        });
        continue;
      }

      if (perm.outcome === 'require_approval') {
        const validation = validateToolArgumentsForApproval(toolDef.id, call.args);
        if (!validation.ok) {
          if (stepId) {
            await admin
              .from('task_steps')
              .update({
                status: 'failed',
                error_message: validation.reason,
                completed_at: new Date().toISOString(),
              })
              .eq('id', stepId);
          }
          fnResponseParts.push({
            functionResponse: {
              name: call.name.replace(/\./g, '__'),
              response: {
                ok: false,
                errorCategory: 'bad_request',
                error: validation.reason,
                requiresReconnect: false,
              },
            },
          });
          continue;
        }

        const { approvalId } = await createApprovalRecord({
          userId: params.userId,
          taskId: params.taskId,
          taskStepId: stepId,
          tool: toolDef,
          connectedAccountId: matchingAccount?.id ?? null,
          title: `Approve ${toolDef.id}`,
          description: perm.reason,
          payload: validation.normalizedArgs,
        });

        if (stepId) {
          await admin
            .from('task_steps')
            .update({ status: 'waiting_approval', result_summary: `Awaiting approval (${approvalId.slice(0, 8)})` })
            .eq('id', stepId);
        }

        const waitMsg = `I paused before running **${toolDef.id}**. A formal pending request is now waiting in the **Human Approval Centre** (\`/app/approvals\`). Please approve or reject it there before anything is executed.`;
        await admin.from('messages').insert({
          conversation_id: params.conversationId,
          user_id: params.userId,
          role: 'assistant',
          content: waitMsg,
          task_id: params.taskId,
          metadata: { approvalId, toolId: toolDef.id, correlationId, proposedPayload: validation.normalizedArgs },
        });
        await updateTask({
          status: 'waiting_for_approval',
          summary: waitMsg,
          token_usage: totalTokens,
          provider_refs: Array.from(usedProviders),
        });
        return {
          status: 'waiting_for_approval',
          approvalId,
          summary: waitMsg,
          proposedPayload: validation.normalizedArgs,
          correlationId,
        };
      }

      toolCallsMade++;
      usedProviders.add(toolDef.provider);
      const startedMs = Date.now();
      const canRetryReadTool = toolDef.actionType === 'read' && toolDef.maxRetries > 0;
      const maxAttempts = canRetryReadTool ? Math.min(toolDef.maxRetries, 1) : 0;
      let retryCount = 0;

      try {
        let output: Record<string, unknown> | undefined;
        let lastToolErr: unknown;

        for (let attempt = 0; attempt <= maxAttempts; attempt++) {
          const remainingBudgetMs = deadlineMs - Date.now();
          if (remainingBudgetMs < MIN_TOOL_BUDGET_MS) {
            throw new Error(`${toolDef.provider.toUpperCase()}_TIMEOUT`);
          }
          const callTimeoutMs = Math.min(toolDef.timeoutMs, Math.max(MIN_TOOL_BUDGET_MS, remainingBudgetMs - 1_000));
          try {
            output = await runWithTimeout(
              executeTool(params.userId, toolDef.id, call.args, matchingAccount, { correlationId }),
              callTimeoutMs,
              toolDef.provider.toUpperCase(),
            );
            break;
          } catch (attemptErr) {
            lastToolErr = attemptErr;
            const classified = classifyProviderFailure(toolDef.provider, attemptErr);
            if (attempt < maxAttempts && classified.retryable) {
              const delayMs = computeBackoffMs(attempt, 350, 1_500);
              if (deadlineMs - Date.now() > delayMs + MIN_TOOL_BUDGET_MS) {
                retryCount++;
                logDiagnostic({
                  correlationId,
                  provider: toolDef.provider,
                  toolId: toolDef.id,
                  stage: 'tool_retry',
                  httpStatus: classified.httpStatus,
                  errorCategory: classified.category,
                  retryCount,
                  durationMs: Date.now() - startedMs,
                  iteration,
                  ok: false,
                });
                await new Promise((resolve) => setTimeout(resolve, delayMs));
                continue;
              }
            }
            throw attemptErr;
          }
        }

        if (!output) throw lastToolErr ?? new Error('TOOL_EMPTY_OUTPUT');

        if (toolDef.id === 'browser.openWebsite' && output.allowed && output.url && output.domain) {
          openUrls.push({ url: String(output.url), domain: String(output.domain) });
        }

        const durationMs = Date.now() - startedMs;
        toolOutcomes.push({
          toolId: toolDef.id,
          provider: toolDef.provider,
          ok: true,
          durationMs,
          retryCount,
        });

        logDiagnostic({
          correlationId,
          provider: toolDef.provider,
          toolId: toolDef.id,
          stage: 'tool_execute',
          retryCount,
          durationMs,
          iteration,
          ok: true,
        });

        if (stepId) {
          await admin
            .from('task_steps')
            .update({
              status: 'completed',
              result_summary: `Succeeded (${durationMs} ms${retryCount > 0 ? `, ${retryCount} retry` : ''})`,
              completed_at: new Date().toISOString(),
            })
            .eq('id', stepId);
        }
        await admin.from('tool_executions').insert({
          user_id: params.userId,
          task_id: params.taskId,
          task_step_id: stepId,
          tool_id: toolDef.id,
          provider: toolDef.provider,
          connected_account_id: matchingAccount?.id ?? null,
          risk_level: toolDef.riskLevel,
          input_sanitised: call.args,
          output_sanitised: output,
          status: 'succeeded',
          duration_ms: durationMs,
        });

        fnResponseParts.push({
          functionResponse: {
            name: call.name.replace(/\./g, '__'),
            response: sanitizeToolResultForGemini(output),
          },
        });
      } catch (err) {
        const durationMs = Date.now() - startedMs;
        const classified = classifyProviderFailure(toolDef.provider, err);
        if (classified.requiresReconnect) {
          reconnectRequiredProviders.add(toolDef.provider);
        }
        toolOutcomes.push({
          toolId: toolDef.id,
          provider: toolDef.provider,
          ok: false,
          durationMs,
          retryCount,
          errorCategory: classified.category,
          requiresReconnect: classified.requiresReconnect,
          safeError: classified.safeMessage,
          httpStatus: classified.httpStatus,
        });

        logDiagnostic({
          correlationId,
          provider: toolDef.provider,
          toolId: toolDef.id,
          stage: 'tool_execute_failed',
          httpStatus: classified.httpStatus,
          errorCategory: classified.category,
          retryCount,
          durationMs,
          iteration,
          ok: false,
        });

        if (stepId) {
          await admin
            .from('task_steps')
            .update({
              status: 'failed',
              error_message: classified.safeMessage,
              completed_at: new Date().toISOString(),
            })
            .eq('id', stepId);
        }
        // Structured error response prevents Gemini from falsely asking users to reconnect.
        fnResponseParts.push({
          functionResponse: {
            name: call.name.replace(/\./g, '__'),
            response: {
              ok: false,
              provider: toolDef.provider,
              errorCategory: classified.category,
              error: classified.safeMessage,
              retryable: classified.retryable,
              requiresReconnect: classified.requiresReconnect,
            },
          },
        });
      }
    }

    modelContents.push({
      role: 'model',
      parts: aiRes.rawModelParts.length > 0
        ? aiRes.rawModelParts
        : aiRes.functionCalls.map((fc) => ({
            functionCall: { name: fc.name.replace(/\./g, '__'), args: fc.args },
            ...(fc.thoughtSignature ? { thoughtSignature: fc.thoughtSignature } : {}),
          })),
    });
    modelContents.push({ role: 'user', parts: fnResponseParts });
  }

  const limitSummary = 'Stopped after reaching the maximum planning iterations for safety.';
  await updateTask({
    status: 'partially_completed',
    summary: limitSummary,
    token_usage: totalTokens,
    result: {
      openUrls,
      correlationId,
      succeededTools: toolOutcomes.filter((t) => t.ok).map((t) => t.toolId),
      failedTools: toolOutcomes.filter((t) => !t.ok),
      reconnectRequiredProviders: Array.from(reconnectRequiredProviders),
    },
    completed_at: new Date().toISOString(),
  });
  return { status: 'partially_completed', summary: limitSummary, correlationId };
}
