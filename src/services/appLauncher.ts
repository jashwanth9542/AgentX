import type { AppLaunchResult, SupportedAppId } from '../types/commands';

export interface AllowlistedApp {
  id: SupportedAppId;
  label: string;
  url: string;
}

export const SUPPORTED_APPS: Record<
  Exclude<SupportedAppId, 'custom_domain'>,
  AllowlistedApp
> = {
  whatsapp: {
    id: 'whatsapp',
    label: 'WhatsApp',
    url: 'https://web.whatsapp.com/',
  },
  youtube: {
    id: 'youtube',
    label: 'YouTube',
    url: 'https://www.youtube.com/',
  },
  gmail: {
    id: 'gmail',
    label: 'Gmail',
    url: 'https://mail.google.com/',
  },
  google: {
    id: 'google',
    label: 'Google',
    url: 'https://www.google.com/',
  },
  google_maps: {
    id: 'google_maps',
    label: 'Google Maps',
    url: 'https://maps.google.com/',
  },
  google_calendar: {
    id: 'google_calendar',
    label: 'Google Calendar',
    url: 'https://calendar.google.com/',
  },
  google_drive: {
    id: 'google_drive',
    label: 'Google Drive',
    url: 'https://drive.google.com/',
  },
  google_meet: {
    id: 'google_meet',
    label: 'Google Meet',
    url: 'https://meet.google.com/',
  },
  amazon: {
    id: 'amazon',
    label: 'Amazon',
    url: 'https://www.amazon.in/',
  },
  flipkart: {
    id: 'flipkart',
    label: 'Flipkart',
    url: 'https://www.flipkart.com/',
  },
  linkedin: {
    id: 'linkedin',
    label: 'LinkedIn',
    url: 'https://www.linkedin.com/',
  },
  instagram: {
    id: 'instagram',
    label: 'Instagram',
    url: 'https://www.instagram.com/',
  },
  chatgpt: {
    id: 'chatgpt',
    label: 'ChatGPT',
    url: 'https://chatgpt.com/',
  },
  github: {
    id: 'github',
    label: 'GitHub',
    url: 'https://github.com/',
  },
  canva: {
    id: 'canva',
    label: 'Canva',
    url: 'https://www.canva.com/',
  },
  netflix: {
    id: 'netflix',
    label: 'Netflix',
    url: 'https://www.netflix.com/',
  },
  spotify: {
    id: 'spotify',
    label: 'Spotify',
    url: 'https://open.spotify.com/',
  },
  wikipedia: {
    id: 'wikipedia',
    label: 'Wikipedia',
    url: 'https://en.wikipedia.org/',
  },
  bing: {
    id: 'bing',
    label: 'Bing',
    url: 'https://www.bing.com/',
  },
};

const ALLOWED_ORIGINS = new Set(
  Object.values(SUPPORTED_APPS).map((a) => new URL(a.url).origin)
);

const PUBLIC_DOMAIN_REGEX =
  /^(?:https?:\/\/)?([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)(?:\/[^\s]*)?$/i;

const BLOCKED_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0']);

/**
 * Validates that a user-supplied domain is a safe public HTTPS website.
 * Rejects javascript:, data:, file:, localhost, and raw IPv4 addresses.
 */
export function validatePublicHttpsUrl(rawDomain: string): string | null {
  const trimmed = rawDomain.trim().replace(/[.,!?]+$/, '');
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;

  const match = trimmed.match(PUBLIC_DOMAIN_REGEX);
  if (!match) return null;

  const hostname = match[1].toLowerCase();
  if (BLOCKED_HOSTS.has(hostname) || /^\d+\.\d+\.\d+\.\d+$/.test(hostname)) {
    return null;
  }

  const tld = hostname.split('.').pop() ?? '';
  if (tld.length < 2 || /^\d+$/.test(tld)) return null;

  try {
    const candidate = /^https?:\/\//i.test(trimmed)
      ? trimmed.replace(/^http:\/\//i, 'https://')
      : `https://${trimmed}`;
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function buildAllowlistedUrl(
  appId: SupportedAppId,
  searchQuery?: string,
  customUrl?: string,
  customLabel?: string
): { label: string; url: string } {
  if (appId === 'custom_domain' && customUrl) {
    return {
      label: customLabel || new URL(customUrl).hostname,
      url: customUrl,
    };
  }

  const app =
    appId === 'custom_domain' ? SUPPORTED_APPS.google : SUPPORTED_APPS[appId];
  const cleaned = searchQuery?.trim();

  if (cleaned) {
    const encoded = encodeURIComponent(cleaned);
    if (appId === 'youtube') {
      return {
        label: `YouTube Search: "${cleaned}"`,
        url: `https://www.youtube.com/results?search_query=${encoded}`,
      };
    }
    if (appId === 'google') {
      return {
        label: `Google Search: "${cleaned}"`,
        url: `https://www.google.com/search?q=${encoded}`,
      };
    }
    if (appId === 'google_maps') {
      return {
        label: `Google Maps: "${cleaned}"`,
        url: `https://www.google.com/maps/search/?api=1&query=${encoded}`,
      };
    }
  }

  return { label: app.label, url: app.url };
}

export function isUrlAllowlisted(url: string, allowCustomPublic = false): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    if (ALLOWED_ORIGINS.has(parsed.origin)) return true;
    if (allowCustomPublic) {
      return validatePublicHttpsUrl(url) !== null;
    }
    return false;
  } catch {
    return false;
  }
}

export function isAgentXExtensionAvailable(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement?.dataset?.agentxExtensionReady === 'true';
}

/**
 * Safely launches a verified HTTPS URL:
 * 1. If AgentX Chrome Extension is active, opens in a new tab via chrome.tabs.create()
 *    while keeping AgentX open in its original tab.
 * 2. Otherwise falls back to window.open(..., '_blank') and same-tab window.location.assign(url).
 */
export function launchAllowlistedApp(
  appId: SupportedAppId,
  searchQuery?: string,
  customUrl?: string,
  customLabel?: string
): AppLaunchResult {
  const { label, url } = buildAllowlistedUrl(appId, searchQuery, customUrl, customLabel);
  const allowCustom = appId === 'custom_domain' && Boolean(customUrl);

  if (!isUrlAllowlisted(url, allowCustom)) {
    return {
      appId,
      label,
      url: SUPPORTED_APPS.google.url,
      confirmed: false,
      popupBlocked: true,
    };
  }

  if (typeof window !== 'undefined' && window.agentxDesktop?.isElectron) {
    try {
      void window.agentxDesktop.openExternalUrl(url);
      return {
        appId,
        label,
        url,
        confirmed: true,
        popupBlocked: false,
      };
    } catch {
      // Fall through
    }
  }

  if (appId !== 'custom_domain' && isAgentXExtensionAvailable()) {
    try {
      window.postMessage(
        {
          type: 'AGENTX_OPEN_ALLOWLISTED_APP',
          appId,
          searchQuery,
          requestId: `launch-${Date.now()}`,
        },
        window.location.origin
      );
      return {
        appId,
        label,
        url,
        confirmed: true,
        popupBlocked: false,
      };
    } catch {
      // Fall through to browser navigation
    }
  }

  try {
    // Do not pass 'noopener,noreferrer' in windowFeatures because it forces
    // window.open to return null even when the tab actually opened.
    const opened = window.open(url, '_blank');
    if (opened) {
      try {
        opened.opener = null;
      } catch {
        // Ignore cross-origin opener assignment restrictions
      }
      return {
        appId,
        label,
        url,
        confirmed: true,
        popupBlocked: false,
      };
    }
    // Same-tab direct navigation fallback when browser blocks new-tab popups
    window.location.assign(url);
    return {
      appId,
      label,
      url,
      confirmed: true,
      popupBlocked: false,
    };
  } catch {
    return {
      appId,
      label,
      url,
      confirmed: false,
      popupBlocked: true,
    };
  }
}
