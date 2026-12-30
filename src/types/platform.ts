export type CapabilityAvailability =
  | 'supported'
  | 'permission_required'
  | 'temporarily_unavailable'
  | 'unsupported'
  | 'not_implemented';

export type PlatformId =
  | 'web'
  | 'chrome_extension'
  | 'windows_desktop'
  | 'android'
  | 'macos'
  | 'linux'
  | 'ios';

export interface PlatformCapabilities {
  platform: PlatformId;
  voiceRecognition: CapabilityAvailability;
  speechSynthesis: CapabilityAvailability;
  appDiscovery: CapabilityAvailability;
  appLaunching: CapabilityAvailability;
  browserNavigation: CapabilityAvailability;
  camera: CapabilityAvailability;
  cameraZoom: CapabilityAvailability;
  contacts: CapabilityAvailability;
  dialer: CapabilityAvailability;
  notifications: CapabilityAvailability;
  reminders: CapabilityAvailability;
  screenAssistance: CapabilityAvailability;
  fileSelection: CapabilityAvailability;
  mediaControls: CapabilityAvailability;
  systemVolume: CapabilityAvailability;
}

export interface PlatformAdapter {
  id: PlatformId;
  label: string;
  detectCapabilities(): Promise<PlatformCapabilities>;
}

export interface PersonalShortcut {
  id: string;
  name: string;
  destination: string;
  action: 'open_url' | 'open_app_group';
  deviceType: PlatformId;
  lastSuccessfulUse?: string;
  createdAt: string;
}

export interface DiscoveredAppEntry {
  id: string;
  name: string;
  aliases: string[];
  source: 'shortcut' | 'verified_web' | 'windows_index';
  destination: string;
  requiresConfirmation?: boolean;
}

export interface RegisteredDevice {
  id: string;
  name: string;
  platform: PlatformId;
  pairedAt: string;
  lastSeenAt: string;
  syncEnabled: boolean;
}

export interface AgentXDesktopBridge {
  isElectron: boolean;
  platform: 'win32';
  discoverApps: () => Promise<{
    ok: boolean;
    apps: Array<{ id: string; appId: string; name: string; destination: string }>;
    error?: string;
  }>;
  launchApp: (appId: string) => Promise<{ ok: boolean; name?: string; error?: string; message?: string }>;
  openExternalUrl: (url: string) => Promise<{ ok: boolean; url?: string; error?: string }>;
  openFolder: (folderName: string) => Promise<{ ok: boolean; folder?: string; error?: string }>;
  controlWindow: (
    action: 'focus' | 'minimize' | 'close',
    processName: string
  ) => Promise<{ ok: boolean; status?: string }>;
  setSystemVolume: (
    action: 'up' | 'down' | 'mute' | 'unmute'
  ) => Promise<{ ok: boolean }>;
  restoreMainWindow: () => Promise<{ ok: boolean }>;
  minimizeMainWindow: () => Promise<{ ok: boolean }>;
  toggleFloatingRobot: (visible: boolean) => Promise<{ ok: boolean }>;
  startBackgroundVoice: () => Promise<{ ok: boolean; alreadyRunning?: boolean; error?: string }>;
  stopBackgroundVoice: () => Promise<{ ok: boolean }>;
  getVoiceDiagnostics?: () => Promise<{
    ok: boolean;
    engine: string;
    installedRecognizers: string[];
    activeRecognizer: string | null;
    status: string;
    lastError: string | null;
  }>;
  onBackgroundVoiceTranscript: (cb: (text: string) => void) => () => void;
  onBackgroundVoiceStatus: (cb: (status: string) => void) => () => void;
  onBackgroundVoiceError: (cb: (errText: string) => void) => () => void;
  onBackgroundVoiceInfo?: (
    cb: (info: {
      engine?: string;
      installedRecognizers?: string[];
      activeRecognizer?: string | null;
      status?: string;
      lastError?: string | null;
    }) => void
  ) => () => void;
}

declare global {
  interface Window {
    agentxDesktop?: AgentXDesktopBridge;
  }
}
