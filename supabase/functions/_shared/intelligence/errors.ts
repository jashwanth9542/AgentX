/**
 * Standardized backend error codes and response metadata for AgentX Intelligence APIs.
 * Ensures consistent machine-readable error contracts with correlation IDs,
 * retry eligibility, and safe next actions without exposing sensitive internals.
 */

export type AgentXErrorCode =
  | 'INVALID_INPUT'
  | 'UNSUPPORTED_ACTION'
  | 'AMBIGUOUS_INTENT'
  | 'AUTH_REQUIRED'
  | 'ACCOUNT_SUSPENDED'
  | 'PERMISSION_DENIED'
  | 'APPROVAL_REQUIRED'
  | 'APPROVAL_EXPIRED'
  | 'DEVICE_OFFLINE'
  | 'DEVICE_UNAVAILABLE'
  | 'DEVICE_CAPABILITY_MISSING'
  | 'DEVICE_ACTION_EXPIRED'
  | 'SEARCH_PROVIDER_UNAVAILABLE'
  | 'RESEARCH_UNVERIFIED'
  | 'RATE_LIMITED'
  | 'QUOTA_EXCEEDED'
  | 'NETWORK_ERROR'
  | 'PROVIDER_UNAVAILABLE'
  | 'TASK_CANCELLED'
  | 'PARTIAL_SUCCESS'
  | 'REVISION_CONFLICT';

export class AgentXError extends Error {
  readonly code: AgentXErrorCode;
  readonly httpStatus: number;
  readonly retryable: boolean;
  readonly nextAction: string;
  readonly details?: Record<string, unknown>;

  constructor(
    code: AgentXErrorCode,
    message: string,
    options?: {
      httpStatus?: number;
      retryable?: boolean;
      nextAction?: string;
      details?: Record<string, unknown>;
    },
  ) {
    super(message);
    this.name = 'AgentXError';
    this.code = code;
    this.httpStatus = options?.httpStatus ?? DEFAULT_STATUS[code];
    this.retryable = options?.retryable ?? DEFAULT_RETRYABLE[code];
    this.nextAction = options?.nextAction ?? DEFAULT_NEXT_ACTION[code];
    this.details = options?.details;
  }
}

const DEFAULT_STATUS: Record<AgentXErrorCode, number> = {
  INVALID_INPUT: 400,
  UNSUPPORTED_ACTION: 400,
  AMBIGUOUS_INTENT: 200,
  AUTH_REQUIRED: 401,
  ACCOUNT_SUSPENDED: 403,
  PERMISSION_DENIED: 403,
  APPROVAL_REQUIRED: 403,
  APPROVAL_EXPIRED: 409,
  DEVICE_OFFLINE: 409,
  DEVICE_UNAVAILABLE: 409,
  DEVICE_CAPABILITY_MISSING: 400,
  DEVICE_ACTION_EXPIRED: 409,
  SEARCH_PROVIDER_UNAVAILABLE: 503,
  RESEARCH_UNVERIFIED: 200,
  RATE_LIMITED: 429,
  QUOTA_EXCEEDED: 429,
  NETWORK_ERROR: 502,
  PROVIDER_UNAVAILABLE: 503,
  TASK_CANCELLED: 409,
  PARTIAL_SUCCESS: 200,
  REVISION_CONFLICT: 409,
};

const DEFAULT_RETRYABLE: Record<AgentXErrorCode, boolean> = {
  INVALID_INPUT: false,
  UNSUPPORTED_ACTION: false,
  AMBIGUOUS_INTENT: false,
  AUTH_REQUIRED: false,
  ACCOUNT_SUSPENDED: false,
  PERMISSION_DENIED: false,
  APPROVAL_REQUIRED: false,
  APPROVAL_EXPIRED: false,
  DEVICE_OFFLINE: true,
  DEVICE_UNAVAILABLE: true,
  DEVICE_CAPABILITY_MISSING: false,
  DEVICE_ACTION_EXPIRED: false,
  SEARCH_PROVIDER_UNAVAILABLE: true,
  RESEARCH_UNVERIFIED: false,
  RATE_LIMITED: true,
  QUOTA_EXCEEDED: false,
  NETWORK_ERROR: true,
  PROVIDER_UNAVAILABLE: true,
  TASK_CANCELLED: false,
  PARTIAL_SUCCESS: false,
  REVISION_CONFLICT: false,
};

const DEFAULT_NEXT_ACTION: Record<AgentXErrorCode, string> = {
  INVALID_INPUT: 'Correct the request parameters and retry.',
  UNSUPPORTED_ACTION: 'Use a supported allowlisted action.',
  AMBIGUOUS_INTENT: 'Answer the clarification question to proceed.',
  AUTH_REQUIRED: 'Sign in and include a valid Bearer access token.',
  ACCOUNT_SUSPENDED: 'Contact support regarding account status.',
  PERMISSION_DENIED: 'Grant explicit consent or required permissions.',
  APPROVAL_REQUIRED: 'Review and approve the pending request in the Human Approval Centre.',
  APPROVAL_EXPIRED: 'Submit a new command to generate a fresh approval request.',
  DEVICE_OFFLINE: 'Open AgentX on the target device and retry.',
  DEVICE_UNAVAILABLE: 'Register or reconnect an active device.',
  DEVICE_CAPABILITY_MISSING: 'Select a device that declares the required capability.',
  DEVICE_ACTION_EXPIRED: 'Issue a fresh action proposal.',
  SEARCH_PROVIDER_UNAVAILABLE: 'Retry later or configure an optional search provider.',
  RESEARCH_UNVERIFIED: 'Review the candidate source manually before visiting.',
  RATE_LIMITED: 'Wait briefly before retrying.',
  QUOTA_EXCEEDED: 'Wait for quota reset before retrying.',
  NETWORK_ERROR: 'Check connectivity and retry safely.',
  PROVIDER_UNAVAILABLE: 'Wait briefly and retry.',
  TASK_CANCELLED: 'Create a new task if you still want to proceed.',
  PARTIAL_SUCCESS: 'Review completed results and retry failed read steps if needed.',
  REVISION_CONFLICT: 'Reload the latest state, reconcile changes, and save again.',
};

export function formatErrorDetails(
  err: AgentXError,
  correlationId: string,
  durationMs?: number,
): Record<string, unknown> {
  return {
    correlationId,
    errorCategory: err.code,
    retryable: err.retryable,
    nextAction: err.nextAction,
    ...(durationMs !== undefined ? { durationMs: Math.max(0, Math.round(durationMs)) } : {}),
    ...(err.details ?? {}),
  };
}
