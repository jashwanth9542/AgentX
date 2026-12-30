/**
 * Sanitized structured diagnostics, retry timing, error classification,
 * and tool-result serialization helpers shared by AgentX Edge Functions.
 *
 * SECURITY: Never log tokens, API keys, email bodies, document excerpts,
 * prompts, or personal conversation content.
 */

export type ErrorClassification =
  | 'auth_expired'
  | 'missing_credentials'
  | 'missing_scope'
  | 'not_connected'
  | 'rate_limited'
  | 'quota_exceeded'
  | 'transient_server'
  | 'network_error'
  | 'timeout'
  | 'bad_request'
  | 'model_unavailable'
  | 'empty_response'
  | 'content_blocked'
  | 'internal_bug'
  | 'unknown';

export interface StructuredDiagnostic {
  correlationId: string;
  provider: string;
  stage: string;
  httpStatus?: number | null;
  errorCategory?: ErrorClassification;
  retryCount?: number;
  durationMs?: number;
  toolId?: string;
  iteration?: number;
  ok: boolean;
}

export interface ClassifiedFailure {
  category: ErrorClassification;
  httpStatus: number | null;
  retryable: boolean;
  requiresReconnect: boolean;
  safeMessage: string;
}

const SAFE_CORRELATION_ID_RE = /^[A-Za-z0-9._-]{8,80}$/;

export function resolveCorrelationId(req?: Request): string {
  if (req) {
    const incoming = req.headers.get('x-correlation-id') ?? req.headers.get('x-request-id') ?? '';
    const trimmed = incoming.trim();
    if (SAFE_CORRELATION_ID_RE.test(trimmed)) return trimmed;
  }
  return crypto.randomUUID();
}

export function logDiagnostic(entry: StructuredDiagnostic): void {
  // Construct strictly allowlisted fields so sensitive values can never leak.
  const payload: Record<string, unknown> = {
    ts: new Date().toISOString(),
    component: 'agentx-edge',
    correlationId: entry.correlationId,
    provider: entry.provider,
    stage: entry.stage,
    ok: entry.ok,
  };
  if (entry.httpStatus !== undefined && entry.httpStatus !== null) {
    payload.httpStatus = entry.httpStatus;
  }
  if (entry.errorCategory) payload.errorCategory = entry.errorCategory;
  if (entry.retryCount !== undefined) payload.retryCount = entry.retryCount;
  if (entry.durationMs !== undefined) payload.durationMs = Math.max(0, Math.round(entry.durationMs));
  if (entry.toolId) payload.toolId = entry.toolId;
  if (entry.iteration !== undefined) payload.iteration = entry.iteration;

  const line = JSON.stringify(payload);
  if (entry.ok) {
    console.log(line);
  } else if (
    entry.errorCategory === 'transient_server' ||
    entry.errorCategory === 'rate_limited' ||
    entry.errorCategory === 'timeout'
  ) {
    console.warn(line);
  } else {
    console.error(line);
  }
}

export function parseRetryAfterMs(headerValue: string | null | undefined, maxCapMs = 15_000): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(Math.round(seconds * 1000), maxCapMs);
  }

  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const diff = parsedDate - Date.now();
    return diff > 0 ? Math.min(diff, maxCapMs) : 0;
  }

  return null;
}

export function computeBackoffMs(
  retryAttempt: number,
  baseMs = 400,
  maxMs = 4_000,
  jitterFn: () => number = Math.random,
): number {
  const exp = Math.min(baseMs * Math.pow(2, Math.max(0, retryAttempt)), maxMs);
  const jitterFactor = 0.75 + jitterFn() * 0.5; // [0.75, 1.25]
  return Math.min(Math.round(exp * jitterFactor), maxMs);
}

export function extractHttpStatusFromError(rawMessage: string): number | null {
  const m = rawMessage.match(/(?::|\bHTTP\s+|\bstatus\s+)([1-5]\d{2})\b/i);
  if (!m) return null;
  const num = Number(m[1]);
  return Number.isInteger(num) ? num : null;
}

/**
 * Classifies a provider/tool failure strictly using genuine error evidence.
 * Prevents false "reconnect your account" prompts on transient 5xx, rate limits,
 * timeouts, or internal bugs.
 */
export function classifyProviderFailure(
  provider: string,
  err: unknown,
  explicitStatus?: number | null,
): ClassifiedFailure {
  const isRangeOrTypeError = err instanceof RangeError || err instanceof TypeError || err instanceof ReferenceError;
  const raw = err instanceof Error ? err.message : String(err ?? 'UNKNOWN_ERROR');
  const httpStatus = explicitStatus ?? extractHttpStatusFromError(raw);
  const label = provider.replace(/_/g, ' ');

  if (isRangeOrTypeError || /maximum call stack|is not a function|cannot read propert/i.test(raw)) {
    return {
      category: 'internal_bug',
      httpStatus,
      retryable: false,
      requiresReconnect: false,
      safeMessage: `${label} encountered an internal execution error. Your account connection is unchanged; please try again later.`,
    };
  }

  if (/ACCOUNT_NOT_CONNECTED/i.test(raw)) {
    return {
      category: 'not_connected',
      httpStatus: null,
      retryable: false,
      requiresReconnect: true,
      safeMessage: `${label} is not connected. Connect it in Connected Apps to use this action.`,
    };
  }

  if (/GOOGLE_CREDENTIALS_NOT_FOUND|CREDENTIALS_NOT_FOUND/i.test(raw)) {
    return {
      category: 'missing_credentials',
      httpStatus: null,
      retryable: false,
      requiresReconnect: true,
      safeMessage: `${label} credentials are missing. Reconnect ${label} in Connected Apps.`,
    };
  }

  if (
    /GOOGLE_OAUTH_APP_CONFIG_ERROR|GOOGLE_OAUTH_NOT_CONFIGURED|INVALID_CLIENT|UNAUTHORIZED_CLIENT|NOT_CONFIGURED/i.test(
      raw,
    )
  ) {
    return {
      category: 'missing_credentials',
      httpStatus,
      retryable: false,
      requiresReconnect: false,
      safeMessage: `${label} server OAuth client configuration is invalid or incomplete. Your account connection is unchanged.`,
    };
  }

  if (/GOOGLE_TOKEN_REFRESH_TRANSIENT/i.test(raw)) {
    return {
      category: 'transient_server',
      httpStatus,
      retryable: true,
      requiresReconnect: false,
      safeMessage: `${label} token service was temporarily unavailable. Your connection is still saved; please retry shortly.`,
    };
  }

  if (/GOOGLE_TOKEN_EXPIRED|INVALID_GRANT/i.test(raw)) {
    return {
      category: 'auth_expired',
      httpStatus,
      retryable: false,
      requiresReconnect: true,
      safeMessage: `${label} authorization expired or was revoked. Please reconnect ${label} in Connected Apps.`,
    };
  }

  if (/GOOGLE_TOKEN_REFRESH_FAILED/i.test(raw)) {
    const transientRefresh = httpStatus !== null && (httpStatus === 429 || httpStatus >= 500);
    return {
      category: transientRefresh ? 'transient_server' : 'unknown',
      httpStatus,
      retryable: transientRefresh,
      requiresReconnect: false,
      safeMessage: transientRefresh
        ? `${label} token refresh was temporarily unavailable. Your connection is unchanged; please retry shortly.`
        : `${label} token refresh could not be verified${httpStatus ? ` (HTTP ${httpStatus})` : ''}. Your connection is unchanged; check server OAuth logs before reconnecting.`,
    };
  }

  if (httpStatus === 401) {
    return {
      category: 'auth_expired',
      httpStatus: 401,
      retryable: false,
      requiresReconnect: true,
      safeMessage: `${label} authorization expired or was revoked. Please reconnect ${label} in Connected Apps.`,
    };
  }

  if (
    httpStatus === 403 &&
    !/rateLimitExceeded|userRateLimitExceeded|dailyLimitExceeded|quotaExceeded/i.test(raw)
  ) {
    const scopeDenied = /insufficient|scope|permission|ACCESS_TOKEN_SCOPE/i.test(raw);
    return {
      category: 'missing_scope',
      httpStatus: 403,
      retryable: false,
      requiresReconnect: scopeDenied,
      safeMessage: scopeDenied
        ? `${label} is missing required permission scopes. Reconnect ${label} and approve the requested access.`
        : `${label} denied access to this resource (HTTP 403). Verify permissions or reconnect if access changed.`,
    };
  }

  if (httpStatus === 429 || /rateLimitExceeded|userRateLimitExceeded|QUOTA_EXCEEDED|RATE_LIMIT/i.test(raw)) {
    return {
      category: 'rate_limited',
      httpStatus: httpStatus ?? 429,
      retryable: true,
      requiresReconnect: false,
      safeMessage: `${label} rate limit or quota was temporarily reached. Your connection is fine; please retry shortly.`,
    };
  }

  if (/TIMEOUT|ABORT/i.test(raw) || httpStatus === 408 || httpStatus === 504) {
    return {
      category: 'timeout',
      httpStatus,
      retryable: true,
      requiresReconnect: false,
      safeMessage: `${label} timed out. Your connection is unchanged; please retry.`,
    };
  }

  if ((httpStatus !== null && httpStatus >= 500) || /SERVER_ERROR|UNAVAILABLE/i.test(raw)) {
    return {
      category: 'transient_server',
      httpStatus,
      retryable: true,
      requiresReconnect: false,
      safeMessage: `${label} is temporarily unavailable (HTTP ${httpStatus ?? 503}). Your connection is unchanged.`,
    };
  }

  if (/NETWORK_ERROR|fetch failed|ECONNRESET|ENOTFOUND/i.test(raw)) {
    return {
      category: 'network_error',
      httpStatus: null,
      retryable: true,
      requiresReconnect: false,
      safeMessage: `Network error reaching ${label}. Your connection is unchanged; please retry.`,
    };
  }

  if (httpStatus === 400) {
    return {
      category: 'bad_request',
      httpStatus: 400,
      retryable: false,
      requiresReconnect: false,
      safeMessage: `${label} rejected the query parameters (HTTP 400). Try rephrasing the request.`,
    };
  }

  return {
    category: 'unknown',
    httpStatus,
    retryable: false,
    requiresReconnect: false,
    safeMessage: `${label} could not complete this request${httpStatus ? ` (HTTP ${httpStatus})` : ''}. Your connection is unchanged.`,
  };
}

/**
 * Ensures tool responses sent to Gemini are always valid, bounded JSON objects
 * without undefined values or excessive size that can break multi-tool turns.
 */
export function sanitizeToolResultForGemini(
  value: unknown,
  maxTotalChars = 6_000,
  maxStringChars = 900,
  maxArrayItems = 12,
): Record<string, unknown> {
  const clean = (input: unknown, depth: number): unknown => {
    if (input === null || input === undefined) return null;
    if (typeof input === 'string') {
      return input.length > maxStringChars ? `${input.slice(0, maxStringChars)}...[truncated]` : input;
    }
    if (typeof input === 'number') {
      return Number.isFinite(input) ? input : null;
    }
    if (typeof input === 'boolean') return input;
    if (depth >= 5) return '[truncated]';
    if (Array.isArray(input)) {
      const sliced = input.slice(0, maxArrayItems).map((item) => clean(item, depth + 1));
      return sliced;
    }
    if (typeof input === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
        if (v === undefined) continue;
        if (/(access_token|refresh_token|id_token|client_secret|api_key|token_iv|encrypted_)/i.test(k)) {
          continue;
        }
        out[k] = clean(v, depth + 1);
      }
      return out;
    }
    return String(input).slice(0, maxStringChars);
  };

  const normalized = clean(value, 0);
  const obj: Record<string, unknown> =
    normalized !== null && typeof normalized === 'object' && !Array.isArray(normalized)
      ? (normalized as Record<string, unknown>)
      : { result: normalized };

  let serialized = JSON.stringify(obj);
  if (serialized.length <= maxTotalChars) return obj;

  // Compact gracefully by trimming top-level arrays first so structured keys remain intact.
  const compacted: Record<string, unknown> = { ...obj, _truncated: true };
  for (const [k, v] of Object.entries(compacted)) {
    if (Array.isArray(v) && v.length > 5) {
      compacted[k] = v.slice(0, 5);
    } else if (typeof v === 'string' && v.length > 400) {
      compacted[k] = `${v.slice(0, 400)}...[truncated]`;
    }
  }
  serialized = JSON.stringify(compacted);
  if (serialized.length <= maxTotalChars) return compacted;

  return {
    ok: true,
    _truncated: true,
    summary: serialized.slice(0, maxTotalChars - 120),
  };
}
