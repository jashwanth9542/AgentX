import { decryptSecret } from '../crypto.ts';
import { getSupabaseAdmin } from '../supabaseAdmin.ts';

/**
 * Official Phase 8 external provider adapters (local Edge Function source only).
 * All secrets remain server-side. Provider tokens are never returned to clients or Gemini.
 * Write actions require explicit human approval via the deterministic permission engine.
 */

const DEFAULT_TIMEOUT_MS = 12_000;

export type ProviderErrorCategory =
  | 'not_configured'
  | 'oauth_cancelled'
  | 'permission_denied'
  | 'token_expired'
  | 'invalid_account'
  | 'missing_scope'
  | 'provider_unavailable'
  | 'quota_exceeded'
  | 'network_timeout'
  | 'invalid_response'
  | 'approval_required'
  | 'unsupported_capability';

export function categorizeProviderError(raw: string): {
  category: ProviderErrorCategory;
  message: string;
  recoveryAction: string;
} {
  if (/MISSING|UNCONFIGURED/i.test(raw)) {
    return {
      category: 'not_configured',
      message: 'This integration is not yet configured on the server.',
      recoveryAction: 'Configure provider credentials in Supabase Edge Function secrets.',
    };
  }
  if (/401|UNAUTHORIZED|EXPIRED/i.test(raw)) {
    return {
      category: 'token_expired',
      message: 'Provider access token expired or was revoked.',
      recoveryAction: 'Reconnect this application in Connected Apps.',
    };
  }
  if (/403|FORBIDDEN|PERMISSION|SCOPE/i.test(raw)) {
    return {
      category: 'missing_scope',
      message: 'Missing required permission or scope for this action.',
      recoveryAction: 'Reconnect and grant the requested permission scope.',
    };
  }
  if (/429|RATE|QUOTA/i.test(raw)) {
    return {
      category: 'quota_exceeded',
      message: 'Provider API rate limit or quota exceeded.',
      recoveryAction: 'Wait a few minutes and retry.',
    };
  }
  if (/ABORT|TIMEOUT/i.test(raw)) {
    return {
      category: 'network_timeout',
      message: 'Request to provider timed out.',
      recoveryAction: 'Retry once connectivity stabilises.',
    };
  }
  if (/5\d\d|UNAVAILABLE/i.test(raw)) {
    return {
      category: 'provider_unavailable',
      message: 'External provider service is temporarily unavailable.',
      recoveryAction: 'Check provider status and retry later.',
    };
  }
  return {
    category: 'invalid_response',
    message: 'Provider returned an unexpected error response.',
    recoveryAction: 'Check connection status in Connected Apps and retry.',
  };
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getStoredAccessToken(userId: string, connectedAccountId: string): Promise<string> {
  const admin = getSupabaseAdmin();
  const { data: credRows, error } = await admin.rpc('oauth_get_credentials', {
    p_connected_account_id: connectedAccountId,
    p_user_id: userId,
  });
  const data = Array.isArray(credRows) ? credRows[0] : credRows;
  if (error || !data) throw new Error('PROVIDER_CREDENTIALS_NOT_FOUND');
  return decryptSecret(data.encrypted_access_token as string, data.token_iv as string);
}

// ------------------------------------------------------------
// 1. GITHUB (Official REST API 2022-11-28)
// Never pushes code, merges PRs, deletes repos, or changes permissions.
// ------------------------------------------------------------
function githubHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'AgentX-Digital-Employee',
  };
}

export async function githubListRepositories(userId: string, connectedAccountId: string, perPage = 10) {
  const token = await getStoredAccessToken(userId, connectedAccountId);
  const res = await fetchWithTimeout(
    `https://api.github.com/user/repos?sort=updated&per_page=${Math.min(Math.max(1, perPage), 30)}`,
    { headers: githubHeaders(token) },
  );
  if (!res.ok) throw new Error(`GITHUB_LIST_FAILED:${res.status}`);
  const repos = (await res.json()) as Array<{
    id: number;
    full_name: string;
    html_url: string;
    description: string | null;
    language: string | null;
    open_issues_count: number;
    updated_at: string;
  }>;
  return {
    repositories: repos.map((r) => ({
      id: r.id,
      name: r.full_name,
      url: r.html_url,
      description: r.description,
      language: r.language,
      openIssues: r.open_issues_count,
      updatedAt: r.updated_at,
    })),
  };
}

export async function githubListIssues(
  userId: string,
  connectedAccountId: string,
  repoFullName: string,
  state: 'open' | 'closed' | 'all' = 'open',
) {
  const token = await getStoredAccessToken(userId, connectedAccountId);
  const res = await fetchWithTimeout(
    `https://api.github.com/repos/${encodeURIComponent(repoFullName).replace('%2F', '/')}/issues?state=${state}&per_page=20`,
    { headers: githubHeaders(token) },
  );
  if (!res.ok) throw new Error(`GITHUB_ISSUES_FAILED:${res.status}`);
  const items = (await res.json()) as Array<{
    number: number;
    title: string;
    html_url: string;
    state: string;
    pull_request?: unknown;
    updated_at: string;
  }>;
  return {
    issues: items
      .filter((i) => !i.pull_request)
      .map((i) => ({ number: i.number, title: i.title, url: i.html_url, state: i.state, updatedAt: i.updated_at })),
  };
}

export async function githubGetRecentActivity(userId: string, connectedAccountId: string, repoFullName: string) {
  const token = await getStoredAccessToken(userId, connectedAccountId);
  const safeRepo = repoFullName.split('/').map(encodeURIComponent).join('/');
  const [commitsRes, prsRes] = await Promise.all([
    fetchWithTimeout(`https://api.github.com/repos/${safeRepo}/commits?per_page=10`, { headers: githubHeaders(token) }),
    fetchWithTimeout(`https://api.github.com/repos/${safeRepo}/pulls?state=open&per_page=10`, { headers: githubHeaders(token) }),
  ]);
  const commits = commitsRes.ok
    ? ((await commitsRes.json()) as Array<{ sha: string; html_url: string; commit: { message: string; author?: { date?: string } } }>)
    : [];
  const prs = prsRes.ok
    ? ((await prsRes.json()) as Array<{ number: number; title: string; html_url: string; state: string }>)
    : [];
  return {
    commits: commits.map((c) => ({
      sha: c.sha.slice(0, 7),
      message: c.commit.message.split('\n')[0],
      date: c.commit.author?.date ?? null,
      url: c.html_url,
    })),
    openPullRequests: prs.map((p) => ({ number: p.number, title: p.title, url: p.html_url })),
  };
}

export async function githubCreateIssue(
  userId: string,
  connectedAccountId: string,
  repoFullName: string,
  title: string,
  body: string,
) {
  const token = await getStoredAccessToken(userId, connectedAccountId);
  const safeRepo = repoFullName.split('/').map(encodeURIComponent).join('/');
  const res = await fetchWithTimeout(`https://api.github.com/repos/${safeRepo}/issues`, {
    method: 'POST',
    headers: { ...githubHeaders(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: title.slice(0, 200), body: body.slice(0, 10_000) }),
  });
  if (!res.ok) throw new Error(`GITHUB_CREATE_ISSUE_FAILED:${res.status}`);
  const issue = (await res.json()) as { number: number; html_url: string; title: string };
  return { status: 'created_verified', number: issue.number, url: issue.html_url, title: issue.title };
}

// ------------------------------------------------------------
// 2. NOTION (Official API 2022-06-28)
// ------------------------------------------------------------
function notionHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    'Notion-Version': '2022-06-28',
    'Content-Type': 'application/json',
  };
}

export async function notionSearch(userId: string, connectedAccountId: string, query: string) {
  const token = await getStoredAccessToken(userId, connectedAccountId);
  const res = await fetchWithTimeout('https://api.notion.com/v1/search', {
    method: 'POST',
    headers: notionHeaders(token),
    body: JSON.stringify({ query, page_size: 15 }),
  });
  if (!res.ok) throw new Error(`NOTION_SEARCH_FAILED:${res.status}`);
  const data = (await res.json()) as { results?: Array<{ id: string; url: string; object: string; last_edited_time?: string }> };
  return {
    results: (data.results ?? []).map((item) => ({
      id: item.id,
      object: item.object,
      url: item.url,
      lastEdited: item.last_edited_time ?? null,
    })),
  };
}

export async function notionReadPage(userId: string, connectedAccountId: string, pageId: string) {
  const token = await getStoredAccessToken(userId, connectedAccountId);
  const res = await fetchWithTimeout(
    `https://api.notion.com/v1/blocks/${encodeURIComponent(pageId)}/children?page_size=50`,
    { headers: notionHeaders(token) },
  );
  if (!res.ok) throw new Error(`NOTION_READ_FAILED:${res.status}`);
  const data = (await res.json()) as { results?: Array<Record<string, unknown>> };
  const textBlocks = (data.results ?? [])
    .map((b) => {
      const t = String(b.type ?? '');
      const inner = b[t] as { rich_text?: Array<{ plain_text?: string }> } | undefined;
      return inner?.rich_text?.map((rt) => rt.plain_text ?? '').join('') ?? '';
    })
    .filter(Boolean);
  return { pageId, excerpt: textBlocks.join('\n').slice(0, 8000), blockCount: textBlocks.length };
}

export async function notionCreatePage(
  userId: string,
  connectedAccountId: string,
  parentPageId: string,
  title: string,
  content: string,
) {
  const token = await getStoredAccessToken(userId, connectedAccountId);
  const res = await fetchWithTimeout('https://api.notion.com/v1/pages', {
    method: 'POST',
    headers: notionHeaders(token),
    body: JSON.stringify({
      parent: { page_id: parentPageId },
      properties: { title: { title: [{ text: { content: title.slice(0, 200) } }] } },
      children: [
        {
          object: 'block',
          type: 'paragraph',
          paragraph: { rich_text: [{ type: 'text', text: { content: content.slice(0, 1900) } }] },
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`NOTION_CREATE_FAILED:${res.status}`);
  const page = (await res.json()) as { id: string; url: string };
  return { status: 'created_verified', id: page.id, url: page.url };
}

// ------------------------------------------------------------
// 3. SLACK (Official Web API)
// ------------------------------------------------------------
export async function slackListChannels(userId: string, connectedAccountId: string) {
  const token = await getStoredAccessToken(userId, connectedAccountId);
  const res = await fetchWithTimeout('https://slack.com/api/conversations.list?types=public_channel,private_channel&limit=30', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`SLACK_CHANNELS_FAILED:${res.status}`);
  const data = (await res.json()) as { ok: boolean; error?: string; channels?: Array<{ id: string; name: string; is_private: boolean }> };
  if (!data.ok) throw new Error(`SLACK_API_ERROR:${data.error ?? 'unknown'}`);
  return { channels: (data.channels ?? []).map((c) => ({ id: c.id, name: c.name, isPrivate: c.is_private })) };
}

export async function slackReadMessages(userId: string, connectedAccountId: string, channel: string, limit = 20) {
  const token = await getStoredAccessToken(userId, connectedAccountId);
  const res = await fetchWithTimeout(
    `https://slack.com/api/conversations.history?channel=${encodeURIComponent(channel)}&limit=${Math.min(Math.max(1, limit), 30)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!res.ok) throw new Error(`SLACK_HISTORY_FAILED:${res.status}`);
  const data = (await res.json()) as { ok: boolean; error?: string; messages?: Array<{ ts: string; text?: string; user?: string }> };
  if (!data.ok) throw new Error(`SLACK_API_ERROR:${data.error ?? 'unknown'}`);
  return { messages: (data.messages ?? []).map((m) => ({ ts: m.ts, user: m.user ?? 'unknown', text: (m.text ?? '').slice(0, 800) })) };
}

export async function slackSendMessage(
  userId: string,
  connectedAccountId: string,
  channel: string,
  text: string,
) {
  const token = await getStoredAccessToken(userId, connectedAccountId);
  const res = await fetchWithTimeout('https://slack.com/api/chat.postMessage', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ channel, text: text.slice(0, 3000) }),
  });
  if (!res.ok) throw new Error(`SLACK_SEND_FAILED:${res.status}`);
  const data = (await res.json()) as { ok: boolean; error?: string; ts?: string };
  if (!data.ok) throw new Error(`SLACK_API_ERROR:${data.error ?? 'unknown'}`);
  return { status: 'sent_verified', ts: data.ts };
}

// ------------------------------------------------------------
// 4. TELEGRAM (Official Bot API)
// Uses server-configured TELEGRAM_BOT_TOKEN; never sends unsolicited messages.
// ------------------------------------------------------------
export async function telegramSendNotification(chatId: string, text: string) {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!botToken) throw new Error('TELEGRAM_BOT_TOKEN_MISSING');
  const res = await fetchWithTimeout(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 3800) }),
  });
  if (!res.ok) throw new Error(`TELEGRAM_SEND_FAILED:${res.status}`);
  const data = (await res.json()) as { ok: boolean; result?: { message_id: number } };
  if (!data.ok) throw new Error('TELEGRAM_API_ERROR');
  return { status: 'sent_verified', messageId: data.result?.message_id };
}

// ------------------------------------------------------------
// 5. DISCORD (Official REST v10 Bot API — no personal account automation)
// ------------------------------------------------------------
export async function discordListChannels(guildId: string) {
  const botToken = Deno.env.get('DISCORD_BOT_TOKEN');
  if (!botToken) throw new Error('DISCORD_BOT_TOKEN_MISSING');
  const res = await fetchWithTimeout(`https://discord.com/api/v10/guilds/${encodeURIComponent(guildId)}/channels`, {
    headers: { Authorization: `Bot ${botToken}` },
  });
  if (!res.ok) throw new Error(`DISCORD_CHANNELS_FAILED:${res.status}`);
  const items = (await res.json()) as Array<{ id: string; name: string; type: number }>;
  return { channels: items.filter((c) => c.type === 0).map((c) => ({ id: c.id, name: c.name })) };
}

export async function discordSendMessage(channelId: string, content: string) {
  const botToken = Deno.env.get('DISCORD_BOT_TOKEN');
  if (!botToken) throw new Error('DISCORD_BOT_TOKEN_MISSING');
  const res = await fetchWithTimeout(`https://discord.com/api/v10/channels/${encodeURIComponent(channelId)}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bot ${botToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: content.slice(0, 1900) }),
  });
  if (!res.ok) throw new Error(`DISCORD_SEND_FAILED:${res.status}`);
  const msg = (await res.json()) as { id: string };
  return { status: 'sent_verified', id: msg.id };
}

// ------------------------------------------------------------
// 6. MICROSOFT OUTLOOK (Microsoft Graph Delegated OAuth)
// ------------------------------------------------------------
export async function outlookSearchMail(userId: string, connectedAccountId: string, query: string, top = 10) {
  const token = await getStoredAccessToken(userId, connectedAccountId);
  const url = `https://graph.microsoft.com/v1.0/me/messages?$search=${encodeURIComponent(`"${query}"`)}&$top=${Math.min(Math.max(1, top), 20)}&$select=id,subject,from,receivedDateTime,bodyPreview,webLink`;
  const res = await fetchWithTimeout(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`OUTLOOK_MAIL_FAILED:${res.status}`);
  const data = (await res.json()) as {
    value?: Array<{ id: string; subject: string; receivedDateTime: string; bodyPreview: string; webLink: string; from?: { emailAddress?: { address?: string } } }>;
  };
  return {
    messages: (data.value ?? []).map((m) => ({
      id: m.id,
      subject: m.subject,
      from: m.from?.emailAddress?.address ?? 'unknown',
      receivedAt: m.receivedDateTime,
      preview: m.bodyPreview.slice(0, 400),
      url: m.webLink,
    })),
  };
}

export async function outlookListEvents(userId: string, connectedAccountId: string, startIso: string, endIso: string) {
  const token = await getStoredAccessToken(userId, connectedAccountId);
  const url = `https://graph.microsoft.com/v1.0/me/calendarView?startDateTime=${encodeURIComponent(startIso)}&endDateTime=${encodeURIComponent(endIso)}&$top=25&$select=id,subject,start,end,webLink`;
  const res = await fetchWithTimeout(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`OUTLOOK_EVENTS_FAILED:${res.status}`);
  const data = (await res.json()) as { value?: Array<{ id: string; subject: string; start: { dateTime: string }; end: { dateTime: string }; webLink: string }> };
  return {
    events: (data.value ?? []).map((e) => ({
      id: e.id,
      subject: e.subject,
      start: e.start.dateTime,
      end: e.end.dateTime,
      url: e.webLink,
    })),
  };
}

export async function outlookCreateDraft(userId: string, connectedAccountId: string, to: string, subject: string, body: string) {
  const token = await getStoredAccessToken(userId, connectedAccountId);
  const res = await fetchWithTimeout('https://graph.microsoft.com/v1.0/me/messages', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subject: subject.slice(0, 200),
      body: { contentType: 'Text', content: body.slice(0, 10_000) },
      toRecipients: [{ emailAddress: { address: to } }],
    }),
  });
  if (!res.ok) throw new Error(`OUTLOOK_DRAFT_FAILED:${res.status}`);
  const msg = (await res.json()) as { id: string; webLink?: string };
  return { status: 'draft_created', id: msg.id, url: msg.webLink ?? null };
}

// ------------------------------------------------------------
// 7. WHATSAPP BUSINESS CLOUD API (Official Meta API only)
// Never accesses personal WhatsApp accounts.
// ------------------------------------------------------------
export async function whatsappSendApprovedTemplate(toPhoneE164: string, templateName: string, languageCode = 'en_US') {
  const token = Deno.env.get('WHATSAPP_ACCESS_TOKEN');
  const phoneId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');
  if (!token || !phoneId) throw new Error('WHATSAPP_CREDENTIALS_MISSING');
  const res = await fetchWithTimeout(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: toPhoneE164,
      type: 'template',
      template: { name: templateName, language: { code: languageCode } },
    }),
  });
  if (!res.ok) throw new Error(`WHATSAPP_SEND_FAILED:${res.status}`);
  const data = (await res.json()) as { messages?: Array<{ id: string }> };
  return { status: 'sent_verified', messageId: data.messages?.[0]?.id ?? null };
}

// ------------------------------------------------------------
// 8. LINKEDIN (Official API — no scraping, no unsupported DMs)
// ------------------------------------------------------------
export async function linkedinGetProfile(userId: string, connectedAccountId: string) {
  const token = await getStoredAccessToken(userId, connectedAccountId);
  const res = await fetchWithTimeout('https://api.linkedin.com/v2/userinfo', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`LINKEDIN_PROFILE_FAILED:${res.status}`);
  const profile = (await res.json()) as { sub: string; name?: string; email?: string };
  return { id: profile.sub, name: profile.name ?? null, email: profile.email ?? null };
}

export async function linkedinPublishApprovedPost(userId: string, connectedAccountId: string, authorUrn: string, text: string) {
  const token = await getStoredAccessToken(userId, connectedAccountId);
  const res = await fetchWithTimeout('https://api.linkedin.com/v2/ugcPosts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify({
      author: authorUrn,
      lifecycleState: 'PUBLISHED',
      specificContent: {
        'com.linkedin.ugc.ShareContent': {
          shareCommentary: { text: text.slice(0, 3000) },
          shareMediaCategory: 'NONE',
        },
      },
      visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' },
    }),
  });
  if (!res.ok) throw new Error(`LINKEDIN_POST_FAILED:${res.status}`);
  return { status: 'published_verified' };
}
