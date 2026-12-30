import type {
  AgentContext,
  ChameleonSettings,
  CommandHistoryItem,
  ConversationMessage,
  HomepageStyle,
  LiveWorldPreset,
  MemoryEntry,
  MovementMode,
  PersonalityConfig,
  PersonalityModeId,
  RoomEnvironmentPreset,
  StudentProfile,
  UserMood,
} from '../types/agentx';
import type { EasyModeSettings, SpeechLocale, VoicePreferences } from '../types/commands';

export const MEMORY_STORAGE_KEY = 'agentx_local_memory_v1';
export const MEMORY_SCHEMA_VERSION = 1;

export interface PersistedAgentXState {
  schemaVersion: number;
  studentProfile: StudentProfile;
  personalityMode: PersonalityModeId;
  selectedMood: UserMood;
  worldPreset: LiveWorldPreset;
  homepageStyle: HomepageStyle;
  movementMode: MovementMode;
  chameleonSettings: ChameleonSettings;
  easyModeSettings: EasyModeSettings;
  speechLocale: SpeechLocale;
  voicePreferences: VoicePreferences;
  autoListenOnOpen: boolean;
  roomEnvironment: RoomEnvironmentPreset;
  effectsIntensity: number;
  lowPerformanceMode: boolean;
  memoryEnabled: boolean;
  memories: MemoryEntry[];
  conversationMessages: ConversationMessage[];
  commandHistory: CommandHistoryItem[];
}

export const DEFAULT_STUDENT_PROFILE: StudentProfile = {
  name: '',
  nickname: '',
  college: '',
  course: '',
  academicYear: '',
  subjects: [],
  academicGoals: '',
  preferredLanguage: 'en',
  defaultPersonality: 'mava',
  voiceRate: 1.02,
  voicePitch: 1.04,
};

export const DEFAULT_MEMORIES: MemoryEntry[] = [
  {
    id: 'mem-demo-1',
    title: 'Preferred Study Style',
    content: 'Short 25-minute active recall blocks with 5-minute breaks.',
    category: 'preference',
    enabled: true,
    createdAt: '2026-12-29T09:00:00.000Z',
    updatedAt: '2026-12-29T09:00:00.000Z',
  },
  {
    id: 'mem-demo-2',
    title: 'Hackathon Goal',
    content: 'Build an expressive, student-first autonomous AI companion.',
    category: 'goal',
    enabled: true,
    createdAt: '2026-12-29T09:05:00.000Z',
    updatedAt: '2026-12-29T09:05:00.000Z',
  },
];

export function getDefaultMovementMode(): MovementMode {
  if (typeof window === 'undefined') return 'follow-me';
  const isDesktop = window.innerWidth >= 768 && window.matchMedia?.('(pointer: fine)').matches !== false;
  return isDesktop ? 'follow-me' : 'playful';
}

export function createDefaultPersistedState(): PersistedAgentXState {
  return {
    schemaVersion: MEMORY_SCHEMA_VERSION,
    studentProfile: { ...DEFAULT_STUDENT_PROFILE },
    personalityMode: 'mava',
    selectedMood: 'chill',
    worldPreset: 'auto',
    homepageStyle: 'virtual-world',
    movementMode: getDefaultMovementMode(),
    chameleonSettings: {
      enabled: true,
      colorMode: 'auto',
      fixedColorHex: '#8b5cf6',
      glowIntensity: 0.85,
      trailsEnabled: true,
    },
    easyModeSettings: {
      enabled: false,
      slowerSpeech: true,
    },
    speechLocale: 'en-IN',
    voicePreferences: {
      selectedVoiceURI: '',
      voiceByLocale: {},
      volume: 1,
    },
    autoListenOnOpen: false,
    roomEnvironment: 'auto',
    effectsIntensity: 0.85,
    lowPerformanceMode: false,
    memoryEnabled: true,
    memories: DEFAULT_MEMORIES,
    conversationMessages: [],
    commandHistory: [],
  };
}

/**
 * Safely loads persisted state from localStorage.
 * Handles corrupted JSON, missing fields, or older schemas gracefully.
 */
export function getMemoryStorageKey(accountId = 'guest'): string {
  return accountId === 'guest'
    ? MEMORY_STORAGE_KEY
    : `${MEMORY_STORAGE_KEY}::${accountId}`;
}

export function loadPersistedState(accountId = 'guest'): PersistedAgentXState {
  const fallback = createDefaultPersistedState();
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback;
  }

  try {
    const raw = window.localStorage.getItem(getMemoryStorageKey(accountId));
    if (!raw) return fallback;

    const parsed = JSON.parse(raw) as Partial<PersistedAgentXState>;
    if (!parsed || typeof parsed !== 'object') {
      return fallback;
    }

    if (parsed.schemaVersion !== MEMORY_SCHEMA_VERSION) {
      return fallback;
    }

    return {
      schemaVersion: MEMORY_SCHEMA_VERSION,
      studentProfile: {
        ...DEFAULT_STUDENT_PROFILE,
        ...(parsed.studentProfile && typeof parsed.studentProfile === 'object'
          ? parsed.studentProfile
          : {}),
        subjects: Array.isArray(parsed.studentProfile?.subjects)
          ? parsed.studentProfile.subjects.filter((s) => typeof s === 'string')
          : [],
      },
      personalityMode: parsed.personalityMode ?? fallback.personalityMode,
      selectedMood: parsed.selectedMood ?? fallback.selectedMood,
      worldPreset: parsed.worldPreset ?? fallback.worldPreset,
      homepageStyle: parsed.homepageStyle ?? fallback.homepageStyle,
      movementMode: parsed.movementMode ?? fallback.movementMode,
      chameleonSettings: {
        ...fallback.chameleonSettings,
        ...(parsed.chameleonSettings && typeof parsed.chameleonSettings === 'object'
          ? parsed.chameleonSettings
          : {}),
      },
      easyModeSettings: {
        ...fallback.easyModeSettings,
        ...(parsed.easyModeSettings && typeof parsed.easyModeSettings === 'object'
          ? parsed.easyModeSettings
          : {}),
      },
      speechLocale: parsed.speechLocale ?? fallback.speechLocale,
      voicePreferences: {
        ...fallback.voicePreferences,
        ...(parsed.voicePreferences && typeof parsed.voicePreferences === 'object'
          ? parsed.voicePreferences
          : {}),
        voiceByLocale: {
          ...(parsed.voicePreferences?.voiceByLocale ?? {}),
        },
      },
      autoListenOnOpen:
        typeof parsed.autoListenOnOpen === 'boolean'
          ? parsed.autoListenOnOpen
          : fallback.autoListenOnOpen,
      roomEnvironment: parsed.roomEnvironment ?? fallback.roomEnvironment,
      effectsIntensity:
        typeof parsed.effectsIntensity === 'number'
          ? Math.max(0.25, Math.min(1, parsed.effectsIntensity))
          : fallback.effectsIntensity,
      lowPerformanceMode:
        typeof parsed.lowPerformanceMode === 'boolean'
          ? parsed.lowPerformanceMode
          : fallback.lowPerformanceMode,
      memoryEnabled:
        typeof parsed.memoryEnabled === 'boolean'
          ? parsed.memoryEnabled
          : fallback.memoryEnabled,
      memories: Array.isArray(parsed.memories) ? parsed.memories : fallback.memories,
      conversationMessages: Array.isArray(parsed.conversationMessages)
        ? parsed.conversationMessages.slice(-40)
        : [],
      commandHistory: Array.isArray(parsed.commandHistory)
        ? parsed.commandHistory.slice(0, 40)
        : [],
    };
  } catch {
    // Gracefully recover from corrupted localStorage data
    return fallback;
  }
}

export function savePersistedState(
  state: PersistedAgentXState,
  accountId = 'guest'
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(getMemoryStorageKey(accountId), JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export function exportMemoriesAsJson(
  profile: StudentProfile,
  memories: MemoryEntry[]
): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      schemaVersion: MEMORY_SCHEMA_VERSION,
      note: 'Local browser memory export from AgentX. No backend or media streams included.',
      studentProfile: profile,
      memories,
    },
    null,
    2
  );
}

/**
 * Constructs a clean AgentContext payload for future Gemini integration.
 * Kept separate from UI components.
 */
export function buildAgentContext(params: {
  profile: StudentProfile;
  personality: PersonalityConfig;
  mood: UserMood;
  memories: MemoryEntry[];
  memoryEnabled: boolean;
  recentMessages: ConversationMessage[];
}): AgentContext {
  return {
    profile: params.profile,
    personality: params.personality,
    mood: params.mood,
    activeMemories: params.memoryEnabled
      ? params.memories.filter((m) => m.enabled)
      : [],
    recentMessages: params.recentMessages.slice(-10),
  };
}
