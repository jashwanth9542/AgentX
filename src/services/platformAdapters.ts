import type { PlatformAdapter, PlatformCapabilities } from '../types/platform';
import { isAgentXExtensionAvailable } from './appLauncher';

function detectBrowserVoice(): PlatformCapabilities['voiceRecognition'] {
  if (typeof window === 'undefined') return 'unsupported';
  const hasSr =
    'SpeechRecognition' in window || 'webkitSpeechRecognition' in window;
  return hasSr ? 'permission_required' : 'unsupported';
}

export const WebAdapter: PlatformAdapter = {
  id: 'web',
  label: 'Web Browser',
  async detectCapabilities(): Promise<PlatformCapabilities> {
    const hasWindow = typeof window !== 'undefined';
    const hasNotif = hasWindow && 'Notification' in window;
    const notifStatus: PlatformCapabilities['notifications'] = !hasNotif
      ? 'unsupported'
      : window.Notification.permission === 'granted'
      ? 'supported'
      : 'permission_required';

    return {
      platform: 'web',
      voiceRecognition: detectBrowserVoice(),
      speechSynthesis:
        hasWindow && 'speechSynthesis' in window ? 'supported' : 'unsupported',
      appDiscovery: 'supported', // Local verified web & user shortcut index
      appLaunching: 'supported',
      browserNavigation: 'supported',
      camera:
        typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)
          ? 'permission_required'
          : 'unsupported',
      cameraZoom: 'unsupported',
      contacts: 'unsupported',
      dialer: 'unsupported',
      notifications: notifStatus,
      reminders: 'supported',
      screenAssistance:
        typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia)
          ? 'permission_required'
          : 'unsupported',
      fileSelection: 'supported',
      mediaControls: 'supported',
      systemVolume: 'unsupported',
    };
  },
};

export const ChromeExtensionAdapter: PlatformAdapter = {
  id: 'chrome_extension',
  label: 'AgentX Chrome Extension',
  async detectCapabilities(): Promise<PlatformCapabilities> {
    const base = await WebAdapter.detectCapabilities();
    const ready = isAgentXExtensionAvailable();
    return {
      ...base,
      platform: 'chrome_extension',
      browserNavigation: ready ? 'supported' : 'temporarily_unavailable',
      mediaControls: ready ? 'supported' : base.mediaControls,
    };
  },
};

export const WindowsDesktopAdapter: PlatformAdapter = {
  id: 'windows_desktop',
  label: 'Windows Desktop Companion',
  async detectCapabilities(): Promise<PlatformCapabilities> {
    const base = await WebAdapter.detectCapabilities();
    const bridgeReady =
      typeof window !== 'undefined' && Boolean(window.agentxDesktop?.isElectron);
    return {
      ...base,
      platform: 'windows_desktop',
      voiceRecognition: bridgeReady ? 'supported' : base.voiceRecognition,
      appDiscovery: bridgeReady ? 'supported' : 'temporarily_unavailable',
      appLaunching: bridgeReady ? 'supported' : base.appLaunching,
      systemVolume: bridgeReady ? 'supported' : 'temporarily_unavailable',
    };
  },
};

export const AndroidAdapter: PlatformAdapter = {
  id: 'android',
  label: 'Android Companion (Interface)',
  async detectCapabilities(): Promise<PlatformCapabilities> {
    const base = await WebAdapter.detectCapabilities();
    return {
      ...base,
      platform: 'android',
      appDiscovery: 'not_implemented',
      cameraZoom: 'not_implemented',
      contacts: 'not_implemented',
      dialer: 'not_implemented',
    };
  },
};

export const MacOSAdapter: PlatformAdapter = {
  id: 'macos',
  label: 'macOS Companion (Interface)',
  async detectCapabilities(): Promise<PlatformCapabilities> {
    const base = await WebAdapter.detectCapabilities();
    return { ...base, platform: 'macos', appDiscovery: 'not_implemented' };
  },
};

export const LinuxAdapter: PlatformAdapter = {
  id: 'linux',
  label: 'Linux Companion (Interface)',
  async detectCapabilities(): Promise<PlatformCapabilities> {
    const base = await WebAdapter.detectCapabilities();
    return { ...base, platform: 'linux', appDiscovery: 'not_implemented' };
  },
};

export const IOSAdapter: PlatformAdapter = {
  id: 'ios',
  label: 'iOS Companion (Interface)',
  async detectCapabilities(): Promise<PlatformCapabilities> {
    const base = await WebAdapter.detectCapabilities();
    return {
      ...base,
      platform: 'ios',
      appDiscovery: 'not_implemented',
      contacts: 'not_implemented',
      dialer: 'not_implemented',
    };
  },
};

export async function detectRuntimeCapabilities(): Promise<PlatformCapabilities> {
  if (typeof window !== 'undefined' && window.agentxDesktop?.isElectron) {
    return WindowsDesktopAdapter.detectCapabilities();
  }
  if (isAgentXExtensionAvailable()) {
    return ChromeExtensionAdapter.detectCapabilities();
  }
  return WebAdapter.detectCapabilities();
}
