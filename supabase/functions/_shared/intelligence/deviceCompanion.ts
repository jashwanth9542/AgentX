/**
 * Phase 6: Secure Device Companion action schemas, validation, and lifecycle guards.
 *
 * The Supabase backend NEVER executes local OS operations directly and NEVER
 * emits shell commands, PowerShell, scripts, or unrestricted filesystem paths.
 * It produces typed, validated, expiring action proposals strictly bound to
 * an authenticated user's registered device and declared capabilities.
 */

import { hasControlChars, isSafePublicUrl } from '../validation.ts';
import { AgentXError } from './errors.ts';

export const ALLOWED_DEVICE_ACTIONS = [
  'open_application',
  'close_application',
  'open_website',
  'search_website',
  'search_youtube',
  'play_video',
  'pause_media',
  'resume_media',
  'start_timer',
  'stop_timer',
  'open_study_planner',
  'open_calendar',
  'show_notifications',
  'read_selected_text',
  'explain_selected_text',
  'summarize_selected_text',
  'translate_selected_text',
  'scroll_up',
  'scroll_down',
  'increase_text_size',
  'decrease_text_size',
  'activate_focus_mode',
  'deactivate_focus_mode',
] as const;

export type DeviceActionType = (typeof ALLOWED_DEVICE_ACTIONS)[number];

export const ALLOWED_PLATFORMS = ['desktop_windows', 'desktop_macos', 'desktop_linux', 'android', 'ios', 'web'] as const;
export type DevicePlatform = (typeof ALLOWED_PLATFORMS)[number];

const ACTION_SET = new Set<string>(ALLOWED_DEVICE_ACTIONS);
const PLATFORM_SET = new Set<string>(ALLOWED_PLATFORMS);

const SENSITIVE_DEVICE_ACTIONS = new Set<DeviceActionType>(['close_application']);

const FORBIDDEN_SHELL_PATTERNS =
  /\b(powershell|pwsh|cmd\.exe|bash|sh\s+-c|rm\s+-rf|del\s+\/f|reg\s+add|eval\(|exec\(|invoke-expression|curl\s+.*\|\s*sh|wget\s+.*\|\s*sh|sudo\s+)\b|&&|\|\||;|\$\(|`/i;

const ALLOWED_APPS = new Set([
  'vscode',
  'vs code',
  'visual studio code',
  'chrome',
  'edge',
  'firefox',
  'notepad',
  'calculator',
  'calendar',
  'spotify',
  'terminal',
  'explorer',
  'word',
  'excel',
  'powerpoint',
  'zoom',
  'teams',
  'slack',
  'discord',
  'notion',
  'whatsapp',
  'postman',
  'android studio',
]);

const DEFAULT_DEVICE_TTL_SECONDS = 300;
const DEVICE_ONLINE_WINDOW_MS = 5 * 60_000;

export interface DeviceRecord {
  id: string;
  user_id: string;
  device_name: string;
  platform: DevicePlatform;
  capabilities: string[];
  status: 'active' | 'revoked';
  last_active_at: string;
}

export interface ValidatedDeviceAction {
  actionType: DeviceActionType;
  parameters: Record<string, unknown>;
  requiresApproval: boolean;
  expiresAt: string;
}

export function validateDeviceRegistration(input: {
  deviceName?: unknown;
  platform?: unknown;
  capabilities?: unknown;
}): { deviceName: string; platform: DevicePlatform; capabilities: DeviceActionType[] } {
  const deviceName = String(input.deviceName ?? '').trim();
  if (!deviceName || deviceName.length > 80 || hasControlChars(deviceName)) {
    throw new AgentXError('INVALID_INPUT', 'deviceName must be 1..80 printable characters.');
  }

  const platform = String(input.platform ?? '').trim().toLowerCase();
  if (!PLATFORM_SET.has(platform)) {
    throw new AgentXError('INVALID_INPUT', `Unsupported device platform "${platform}".`);
  }

  if (!Array.isArray(input.capabilities)) {
    throw new AgentXError('INVALID_INPUT', 'capabilities must be an array of supported action types.');
  }

  const uniqueCaps = Array.from(
    new Set(
      input.capabilities
        .map((c) => String(c).trim())
        .filter(Boolean),
    ),
  );

  for (const cap of uniqueCaps) {
    if (!ACTION_SET.has(cap)) {
      throw new AgentXError('UNSUPPORTED_ACTION', `Unsupported device capability: "${cap}".`);
    }
  }

  return {
    deviceName,
    platform: platform as DevicePlatform,
    capabilities: uniqueCaps as DeviceActionType[],
  };
}

export function validateDeviceAction(
  rawAction: unknown,
  rawParams: unknown,
  ttlSeconds = DEFAULT_DEVICE_TTL_SECONDS,
): ValidatedDeviceAction {
  const actionType = String(rawAction ?? '').trim();
  if (!ACTION_SET.has(actionType)) {
    throw new AgentXError(
      'UNSUPPORTED_ACTION',
      `Action "${actionType}" is not in the device companion allowlist. Arbitrary commands/scripts are forbidden.`,
    );
  }

  const params =
    rawParams && typeof rawParams === 'object' && !Array.isArray(rawParams)
      ? (rawParams as Record<string, unknown>)
      : {};

  // Reject any shell injection patterns across string parameters.
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === 'string' && FORBIDDEN_SHELL_PATTERNS.test(v)) {
      throw new AgentXError(
        'PERMISSION_DENIED',
        `Parameter "${k}" contains disallowed shell or script syntax.`,
      );
    }
  }

  const typed = actionType as DeviceActionType;
  const clean: Record<string, unknown> = {};

  switch (typed) {
    case 'open_application':
    case 'close_application': {
      const app = String(params.application ?? '').trim().toLowerCase();
      if (!app || app.length > 60 || !/^[a-z0-9 ._-]+$/i.test(app) || !ALLOWED_APPS.has(app)) {
        throw new AgentXError(
          'INVALID_INPUT',
          `Application "${app || '(empty)'}" is not in the safe application allowlist.`,
        );
      }
      clean.application = app;
      break;
    }
    case 'open_website': {
      const rawUrl = String(params.url ?? params.target ?? '').trim();
      const checked = isSafePublicUrl(rawUrl, { requireHttps: true });
      if (!checked.ok || !checked.url || !checked.domain) {
        throw new AgentXError('INVALID_INPUT', checked.reason ?? 'A safe public HTTPS URL is required.');
      }
      clean.url = checked.url;
      clean.domain = checked.domain;
      break;
    }
    case 'search_website': {
      const rawUrl = String(params.url ?? '').trim();
      const query = String(params.query ?? '').trim().slice(0, 200);
      if (!query) throw new AgentXError('INVALID_INPUT', 'search_website requires a query.');
      const checked = isSafePublicUrl(rawUrl, { requireHttps: true });
      if (!checked.ok || !checked.url) {
        throw new AgentXError('INVALID_INPUT', checked.reason ?? 'A safe public HTTPS base URL is required.');
      }
      clean.url = checked.url;
      clean.query = query;
      break;
    }
    case 'search_youtube': {
      const query = String(params.query ?? '').trim().slice(0, 200);
      if (!query) throw new AgentXError('INVALID_INPUT', 'search_youtube requires a query.');
      clean.query = query;
      break;
    }
    case 'play_video': {
      const videoId = String(params.videoId ?? '').trim();
      const position = params.position !== undefined ? Number(params.position) : 1;
      if (videoId && !/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
        throw new AgentXError('INVALID_INPUT', 'Invalid YouTube videoId format.');
      }
      if (videoId) clean.videoId = videoId;
      clean.position = Math.min(10, Math.max(1, Number.isFinite(position) ? position : 1));
      break;
    }
    case 'start_timer': {
      const minutes = Number(params.minutes ?? 25);
      if (!Number.isFinite(minutes) || minutes < 1 || minutes > 180) {
        throw new AgentXError('INVALID_INPUT', 'Timer minutes must be between 1 and 180.');
      }
      clean.minutes = Math.round(minutes);
      if (typeof params.label === 'string' && params.label.trim()) {
        clean.label = params.label.trim().slice(0, 80);
      }
      break;
    }
    case 'translate_selected_text': {
      const targetLanguage = String(params.targetLanguage ?? 'en').trim().slice(0, 24);
      clean.targetLanguage = targetLanguage;
      break;
    }
    case 'scroll_up':
    case 'scroll_down': {
      const amount = Number(params.amount ?? 300);
      clean.amount = Math.min(2000, Math.max(50, Number.isFinite(amount) ? Math.round(amount) : 300));
      break;
    }
    case 'increase_text_size':
    case 'decrease_text_size': {
      const step = Number(params.step ?? 1);
      clean.step = Math.min(4, Math.max(1, Number.isFinite(step) ? Math.round(step) : 1));
      break;
    }
    default: {
      // Zero-parameter allowlisted actions (pause_media, resume_media, stop_timer, etc.)
      break;
    }
  }

  const clampedTtl = Math.min(Math.max(30, ttlSeconds), 1800);
  return {
    actionType: typed,
    parameters: clean,
    requiresApproval: SENSITIVE_DEVICE_ACTIONS.has(typed) || Boolean(params.requireApproval),
    expiresAt: new Date(Date.now() + clampedTtl * 1000).toISOString(),
  };
}

export function assertDeviceCanExecute(
  device: DeviceRecord | null | undefined,
  requestingUserId: string,
  actionType: DeviceActionType,
  nowMs = Date.now(),
): void {
  if (!device) {
    throw new AgentXError('DEVICE_UNAVAILABLE', 'Target device was not found.');
  }
  if (device.user_id !== requestingUserId) {
    throw new AgentXError('PERMISSION_DENIED', 'Cross-user device access is forbidden.');
  }
  if (device.status !== 'active') {
    throw new AgentXError('DEVICE_UNAVAILABLE', 'Target device has been revoked or deactivated.');
  }
  if (!device.capabilities.includes(actionType)) {
    throw new AgentXError(
      'DEVICE_CAPABILITY_MISSING',
      `Device "${device.device_name}" does not declare capability "${actionType}".`,
    );
  }
  const lastActiveMs = Date.parse(device.last_active_at);
  if (Number.isNaN(lastActiveMs) || nowMs - lastActiveMs > DEVICE_ONLINE_WINDOW_MS) {
    throw new AgentXError(
      'DEVICE_OFFLINE',
      `Device "${device.device_name}" appears offline. Open AgentX on that device to receive actions.`,
    );
  }
}

export function validateActionAcknowledgement(action: {
  id: string;
  user_id: string;
  device_id: string;
  status: string;
  expires_at: string;
}, callerUserId: string, callerDeviceId: string, nowMs = Date.now()): void {
  if (action.user_id !== callerUserId || action.device_id !== callerDeviceId) {
    throw new AgentXError('PERMISSION_DENIED', 'Action does not belong to this user/device.');
  }
  if (action.status === 'completed' || action.status === 'failed') {
    throw new AgentXError('INVALID_INPUT', 'Device action has already been acknowledged.');
  }
  if (action.status === 'cancelled') {
    throw new AgentXError('TASK_CANCELLED', 'Device action was cancelled before execution.');
  }
  if (Date.parse(action.expires_at) <= nowMs) {
    throw new AgentXError('DEVICE_ACTION_EXPIRED', 'Device action expired before execution.');
  }
}
