import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DEMO_CONNECTED_TOOLS,
  DEMO_TIMELINE_STEPS,
  INITIAL_ACTIVITY_LOGS,
} from '../config/mockData';
import {
  PERSONALITY_CONFIGS,
  USER_MOOD_OPTIONS,
  generateSmartGreeting,
} from '../config/personalities';
import { PERSONALITY_THEMES } from '../config/themes';
import { useDemoMissionController } from '../hooks/useDemoMissionController';
import { useMediaPlayer } from '../hooks/useMediaPlayer';
import { useMediaStreams } from '../hooks/useMediaStreams';
import { useReminderScheduler } from '../hooks/useReminderScheduler';
import { useVoiceCommunication } from '../hooks/useVoiceCommunication';
import {
  enterGuestSession,
  logoutAuthSession,
  restoreAuthSession,
  syncSupabaseSession,
} from '../services/authService';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient';
import {
  cancelAgentTask,
  companionDeviceRegister,
  companionMemory,
  companionPlanCancel,
  companionRoutines,
  companionSync,
  fetchUserTimelineData,
  invokeAgentCommand,
  resumeApprovedTask,
  searchYouTubeBackend,
  submitApprovalDecision,
  type BackendExecutionPlan,
  type BackendMemoryItem,
  type BackendRoutine,
} from '../services/supabaseBackendService';
import {
  createDefaultPersistedState,
  getMemoryStorageKey,
  buildAgentContext,
  loadPersistedState,
  savePersistedState,
} from '../services/memoryService';
import {
  getAutopilotStorageKey,
  loadAutopilotData,
  saveAutopilotData,
} from '../services/autopilotService';
import { routeCommand } from '../services/commandRouter';
import { generateDailyBriefing } from '../services/planningService';
import {
  handsFreeClient,
  type CompanionStatusSnapshot,
} from '../services/handsFreeClient';
import {
  familyProfileToUserType,
} from '../config/familyProfiles';
import { getWakeResponseByLanguage } from '../services/wakeVoiceHelper';
import {
  detectRequestedLanguageSwitch,
  evaluateClarification,
  resolveContextualFollowup,
  runIntelligenceResearch,
} from '../services/intelligenceCoreService';
import type {
  ClarificationSession,
  ConversationContextMemory,
  IntelligencePhase,
  StructuredResearchAnswer,
} from '../types/intelligence';
import type {
  ActivityLogEntry,
  AgentContext,
  ChameleonSettings,
  CommandHistoryItem,
  CompanionMood,
  ConnectedTool,
  ConversationMessage,
  CuteQuirk,
  HomepageStyle,
  LiveWorldPreset,
  MemoryCategory,
  MemoryEntry,
  MovementMode,
  NavSectionId,
  PersonalityConfig,
  PersonalityModeId,
  PersonalityTheme,
  RoomEnvironmentPreset,
  StudentProfile,
  TaskTimelineStep,
  UserMood,
} from '../types/agentx';
import type { AuthSession } from '../types/auth';
import type { LibraryArtifact, StudyTask } from '../types/autopilot';
import type { MediLensActionHint } from '../types/mediLens';
import type {
  AppLaunchResult,
  EasyModeSettings,
  PendingClarificationIntent,
  PendingReminderDraft,
  SmartWorkspaceState,
  SpeechLocale,
  VoicePreferences,
} from '../types/commands';

const INACTIVITY_SLEEP_MS = 60_000;

interface AgentXContextValue {
  activeNav: NavSectionId;
  setActiveNav: (nav: NavSectionId) => void;
  isLiveMode: boolean;
  enterLiveMode: () => void;
  exitLiveMode: () => void;
  isStudioFullscreen: boolean;
  enterStudioFullscreen: () => void;
  exitStudioFullscreen: () => void;
  personalityMode: PersonalityModeId;
  setPersonalityMode: (mode: PersonalityModeId) => void;
  personalityConfig: PersonalityConfig;
  theme: PersonalityTheme;
  companionMood: CompanionMood;
  setCompanionMood: (mood: CompanionMood) => void;
  selectedMood: UserMood;
  setSelectedMood: (mood: UserMood) => void;
  smartGreeting: string;
  studentProfile: StudentProfile;
  updateStudentProfile: (patch: Partial<StudentProfile>) => void;
  memoryEnabled: boolean;
  setMemoryEnabled: (enabled: boolean) => void;
  memories: MemoryEntry[];
  addMemory: (entry: { title: string; content: string; category: MemoryCategory }) => void;
  updateMemory: (
    id: string,
    patch: Partial<Pick<MemoryEntry, 'title' | 'content' | 'category' | 'enabled'>>
  ) => void;
  deleteMemory: (id: string) => void;
  clearAllMemories: () => void;
  agentContext: AgentContext;
  isWakingUp: boolean;
  isSwitchingPersonality: boolean;
  isSidebarCollapsed: boolean;
  toggleSidebar: () => void;
  isMobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  isMobileActivityOpen: boolean;
  setMobileActivityOpen: (open: boolean) => void;
  currentObjective: string;
  timelineSteps: TaskTimelineStep[];
  connectedTools: ConnectedTool[];
  activityLogs: ActivityLogEntry[];
  commandHistory: CommandHistoryItem[];
  conversationMessages: ConversationMessage[];
  commandInput: string;
  setCommandInput: (val: string) => void;
  submitDemoCommand: (rawCommand?: string) => void;
  triggerDemoState: (mood: CompanionMood) => void;
  lastDemoNotice: string | null;
  voice: ReturnType<typeof useVoiceCommunication>;
  autoListenOnOpen: boolean;
  setAutoListenOnOpen: (val: boolean) => void;
  activateAgentXSession: () => void;
  media: ReturnType<typeof useMediaStreams>;
  mediaPlayer: ReturnType<typeof useMediaPlayer>;
  missionController: ReturnType<typeof useDemoMissionController>;
  studyTasks: StudyTask[];
  addStudyTask: (task: Omit<StudyTask, 'id' | 'createdAt' | 'completed'>) => void;
  addMultipleStudyTasks: (tasks: StudyTask[]) => void;
  updateStudyTask: (id: string, patch: Partial<StudyTask>) => void;
  deleteStudyTask: (id: string) => void;
  reorderStudyTask: (id: string, direction: 'up' | 'down') => void;
  clearDemoStudyTasks: () => void;
  libraryArtifacts: LibraryArtifact[];
  deleteLibraryArtifact: (id: string) => void;
  reminders: ReturnType<typeof useReminderScheduler>;
  isPlanMyDayOpen: boolean;
  setPlanMyDayOpen: (open: boolean) => void;
  smartWorkspace: SmartWorkspaceState | null;
  dismissSmartWorkspace: () => void;
  worldPreset: LiveWorldPreset;
  setWorldPreset: (preset: LiveWorldPreset) => void;
  homepageStyle: HomepageStyle;
  setHomepageStyle: (style: HomepageStyle) => void;
  movementMode: MovementMode;
  setMovementMode: (mode: MovementMode) => void;
  cuteQuirk: CuteQuirk;
  setCuteQuirk: (quirk: CuteQuirk) => void;
  chameleonSettings: ChameleonSettings;
  updateChameleonSettings: (patch: Partial<ChameleonSettings>) => void;
  easyModeSettings: EasyModeSettings;
  updateEasyModeSettings: (patch: Partial<EasyModeSettings>) => void;
  speechLocale: SpeechLocale;
  setSpeechLocale: (locale: SpeechLocale) => void;
  voicePreferences: VoicePreferences;
  updateVoicePreferences: (patch: Partial<VoicePreferences>) => void;
  pendingLaunchResult: AppLaunchResult | null;
  dismissPendingLaunch: () => void;
  pendingReminderDraft: PendingReminderDraft | null;
  confirmPendingReminder: () => void;
  cancelPendingReminder: () => void;
  scamGuardOpen: boolean;
  setScamGuardOpen: (open: boolean) => void;
  openScamGuard: () => void;
  visionOpen: boolean;
  setVisionOpen: (open: boolean) => void;
  visionHintAction: 'screen' | 'camera' | null;
  openVisionWorkspace: (hint?: 'screen' | 'camera' | null) => void;
  dailyAssistantOpen: boolean;
  setDailyAssistantOpen: (open: boolean) => void;
  openDailyAssistant: () => void;
  mediLensOpen: boolean;
  setMediLensOpen: (open: boolean) => void;
  mediLensHintAction: MediLensActionHint;
  openMediLens: (hint?: MediLensActionHint) => void;
  backendOnline: boolean;
  handsFreeStatus: CompanionStatusSnapshot;
  startPythonHandsFree: () => Promise<void>;
  pausePythonHandsFree: () => Promise<void>;
  stopPythonHandsFree: () => Promise<void>;
  stopPythonSpeaking: () => Promise<void>;
  roomEnvironment: RoomEnvironmentPreset;
  setRoomEnvironment: (env: RoomEnvironmentPreset) => void;
  effectsIntensity: number;
  setEffectsIntensity: (val: number) => void;
  lowPerformanceMode: boolean;
  setLowPerformanceMode: (val: boolean) => void;
  isTabHidden: boolean;
  pendingMissionObjective: string | null;
  launchMissionInWorkspace: (objective: string) => void;
  clearPendingMissionObjective: () => void;
  authSession: AuthSession | null;
  showOnboarding: boolean;
  handleAuthenticatedSession: (session: AuthSession) => void;
  handleContinueAsGuest: () => void;
  completeOnboarding: () => void;
  logoutAccount: () => Promise<void>;
  clearAccountPersonalData: () => void;
  intelligencePhase: IntelligencePhase;
  intelligenceAnswer: StructuredResearchAnswer | null;
  clearIntelligenceAnswer: () => void;
  pendingBackendApproval: {
    approvalId: string;
    taskId: string;
    summary: string;
    actionName?: string;
    provider?: string;
    riskLevel?: number;
    proposedPayload?: Record<string, unknown>;
    status?: string;
    expiresAt?: string;
  } | null;
  resolveBackendApproval: (
    decision: 'approve' | 'reject',
    remember?: boolean
  ) => Promise<void>;
  emergencyStop: () => Promise<void>;
  registeredDeviceId: string | null;
  backendMemories: BackendMemoryItem[];
  refreshBackendMemories: (searchQuery?: string) => Promise<void>;
  createBackendMemory: (params: {
    category: string;
    key: string;
    value: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  updateBackendMemory: (params: {
    memoryId: string;
    category: string;
    key: string;
    value: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  deleteBackendMemory: (memoryId: string) => Promise<{ ok: boolean; error?: string }>;
  clearBackendMemories: () => Promise<{ ok: boolean; error?: string }>;
  backendRoutines: BackendRoutine[];
  routineTemplates: BackendRoutine[];
  refreshBackendRoutines: () => Promise<void>;
  executeBackendRoutine: (routineIdOrSlug: string) => Promise<{ ok: boolean; summary?: string; error?: string }>;
  cancelBackendRoutine: (routineId: string) => Promise<{ ok: boolean; error?: string }>;
  toggleBackendRoutine: (routineId: string, enabled: boolean) => Promise<void>;
  createBackendRoutine: (params: {
    name: string;
    triggerPhrase: string;
    description?: string;
    steps: Array<Record<string, unknown>>;
  }) => Promise<{ ok: boolean; error?: string }>;
  deleteBackendRoutine: (routineId: string) => Promise<void>;
  activeExecutionPlan: BackendExecutionPlan | null;
  setActiveExecutionPlan: (plan: BackendExecutionPlan | null) => void;
  syncWithBackend: () => Promise<void>;
  commandDiagnostic: {
    recognizedTranscript: string;
    parsedIntent: string;
    selectedHandler: string;
    desktopBridgeAvailable: boolean;
    executionResult: string;
    errorMessage: string | null;
  };
}

const AgentXContext = createContext<AgentXContextValue | null>(null);

function formatNowTime(): string {
  const now = new Date();
  return now.toTimeString().slice(0, 8);
}

export const AgentXProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authSession, setAuthSession] = useState<AuthSession | null>(() =>
    restoreAuthSession()
  );
  const accountId = authSession?.userId || 'guest';
  const [initialPersisted] = useState(() => loadPersistedState(accountId));
  const [initialAutopilot] = useState(() => loadAutopilotData(accountId));
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => {
    const sess = restoreAuthSession();
    if (!sess) return false;
    const loaded = loadPersistedState(sess.userId || 'guest');
    return Boolean(sess.isNewSignup || !loaded.studentProfile.onboardingCompleted);
  });
  const [studyTasks, setStudyTasks] = useState<StudyTask[]>(initialAutopilot.tasks);
  const [libraryArtifacts, setLibraryArtifacts] = useState<LibraryArtifact[]>(
    initialAutopilot.artifacts
  );
  const [isPlanMyDayOpen, setPlanMyDayOpen] = useState(false);

  const [activeNav, setActiveNav] = useState<NavSectionId>('command-center');
  const [isLiveMode, setIsLiveMode] = useState(false);
  const [isStudioFullscreen, setIsStudioFullscreen] = useState(false);
  const [studentProfile, setStudentProfile] = useState<StudentProfile>(
    initialPersisted.studentProfile
  );
  const [personalityMode, setPersonalityModeState] = useState<PersonalityModeId>(
    initialPersisted.personalityMode
  );
  const [selectedMood, setSelectedMoodState] = useState<UserMood>(
    initialPersisted.selectedMood
  );
  const [companionMood, setCompanionMoodState] = useState<CompanionMood>('idle');
  const [isWakingUp, setIsWakingUp] = useState(false);
  const [isSwitchingPersonality, setIsSwitchingPersonality] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isMobileNavOpen, setMobileNavOpen] = useState(false);
  const [isMobileActivityOpen, setMobileActivityOpen] = useState(false);

  const [currentObjective] = useState(
    'Standby · Ready for backend integration (Demo Mode)'
  );
  const [timelineSteps] = useState<TaskTimelineStep[]>(DEMO_TIMELINE_STEPS);
  const [connectedTools] = useState<ConnectedTool[]>(DEMO_CONNECTED_TOOLS);
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>(INITIAL_ACTIVITY_LOGS);
  const [memoryEnabled, setMemoryEnabled] = useState<boolean>(
    initialPersisted.memoryEnabled
  );
  const [memories, setMemories] = useState<MemoryEntry[]>(initialPersisted.memories);
  const [commandHistory, setCommandHistory] = useState<CommandHistoryItem[]>(
    initialPersisted.commandHistory
  );

  const initialGreeting = useMemo(
    () =>
      generateSmartGreeting({
        nickname: initialPersisted.studentProfile.nickname,
        language: initialPersisted.studentProfile.preferredLanguage,
        personality: initialPersisted.personalityMode,
      }),
    [initialPersisted]
  );

  const [conversationMessages, setConversationMessages] = useState<ConversationMessage[]>(
    initialPersisted.conversationMessages.length > 0
      ? initialPersisted.conversationMessages
      : [
          {
            id: 'msg-welcome',
            role: 'companion',
            text: initialGreeting,
            timestamp: formatNowTime(),
            mode: initialPersisted.personalityMode,
            isDemo: true,
          },
        ]
  );
  const [commandInput, setCommandInput] = useState('');
  const [lastDemoNotice, setLastDemoNotice] = useState<string | null>(null);
  const [worldPreset, setWorldPreset] = useState<LiveWorldPreset>(
    initialPersisted.worldPreset
  );
  const [homepageStyle, setHomepageStyle] = useState<HomepageStyle>(
    initialPersisted.homepageStyle
  );
  const [movementMode, setMovementMode] = useState<MovementMode>(
    initialPersisted.movementMode
  );
  const [cuteQuirk, setCuteQuirk] = useState<CuteQuirk>('none');
  const [chameleonSettings, setChameleonSettings] = useState<ChameleonSettings>(
    initialPersisted.chameleonSettings
  );
  const [easyModeSettings, setEasyModeSettings] = useState<EasyModeSettings>(
    initialPersisted.easyModeSettings
  );
  const [speechLocale, setSpeechLocale] = useState<SpeechLocale>(
    initialPersisted.speechLocale
  );
  const [voicePreferences, setVoicePreferences] = useState<VoicePreferences>(
    initialPersisted.voicePreferences
  );
  const [autoListenOnOpen, setAutoListenOnOpen] = useState<boolean>(
    initialPersisted.autoListenOnOpen
  );
  const [pendingLaunchResult, setPendingLaunchResult] =
    useState<AppLaunchResult | null>(null);
  const [pendingReminderDraft, setPendingReminderDraft] =
    useState<PendingReminderDraft | null>(null);
  const [pendingClarification, setPendingClarification] =
    useState<PendingClarificationIntent | null>(null);
  const [smartWorkspace, setSmartWorkspace] =
    useState<SmartWorkspaceState | null>(null);
  const preferredMusicSourceRef = useRef<'online' | 'local' | null>(null);
  const [scamGuardOpen, setScamGuardOpen] = useState(false);
  const [visionOpen, setVisionOpen] = useState(false);
  const [visionHintAction, setVisionHintAction] = useState<'screen' | 'camera' | null>(
    null
  );
  const [dailyAssistantOpen, setDailyAssistantOpen] = useState(false);
  const [mediLensOpen, setMediLensOpen] = useState(false);
  const [mediLensHintAction, setMediLensHintAction] = useState<MediLensActionHint>(null);
  const [intelligencePhase, setIntelligencePhase] = useState<IntelligencePhase>('idle');
  const [clarificationSession, setClarificationSession] =
    useState<ClarificationSession | null>(null);
  const [intelligenceAnswer, setIntelligenceAnswer] =
    useState<StructuredResearchAnswer | null>(null);
  const [conversationMemory, setConversationMemory] =
    useState<ConversationContextMemory | null>(null);
  const [backendConversationId, setBackendConversationId] = useState<string | undefined>(
    undefined
  );
  const [pendingBackendApproval, setPendingBackendApproval] = useState<{
    approvalId: string;
    taskId: string;
    summary: string;
    actionName?: string;
    provider?: string;
    riskLevel?: number;
    proposedPayload?: Record<string, unknown>;
    status?: string;
    expiresAt?: string;
  } | null>(null);
  const [registeredDeviceId, setRegisteredDeviceId] = useState<string | null>(() => {
    try {
      return localStorage.getItem('agentx_device_id');
    } catch {
      return null;
    }
  });
  const [backendMemories, setBackendMemories] = useState<BackendMemoryItem[]>([]);
  const [backendRoutines, setBackendRoutines] = useState<BackendRoutine[]>([]);
  const [routineTemplates, setRoutineTemplates] = useState<BackendRoutine[]>([]);
  const [activeExecutionPlan, setActiveExecutionPlan] =
    useState<BackendExecutionPlan | null>(null);
  const lastSyncIsoRef = useRef<string | undefined>(undefined);
  const [commandDiagnostic, setCommandDiagnostic] = useState({
    recognizedTranscript: '—',
    parsedIntent: '—',
    selectedHandler: '—',
    desktopBridgeAvailable:
      typeof window !== 'undefined' && Boolean(window.agentxDesktop?.isElectron),
    executionResult: '—',
    errorMessage: null as string | null,
  });
  const lastInputSourceRef = useRef<'text' | 'voice'>('text');
  const [backendOnline, setBackendOnline] = useState(false);
  const [handsFreeStatus, setHandsFreeStatus] = useState<CompanionStatusSnapshot>({
    status: 'disabled',
    handsFreeEnabled: false,
    isListening: false,
    isSpeaking: false,
    isPaused: false,
    lastTranscript: '',
    lastResponse: '',
    lastAction: '',
    errorMessage: null,
    voskAvailable: false,
    micAvailable: false,
  });
  const [roomEnvironment, setRoomEnvironment] = useState<RoomEnvironmentPreset>(
    initialPersisted.roomEnvironment
  );
  const [effectsIntensity, setEffectsIntensity] = useState(
    initialPersisted.effectsIntensity
  );
  const [lowPerformanceMode, setLowPerformanceMode] = useState(
    initialPersisted.lowPerformanceMode
  );
  const [isTabHidden, setIsTabHidden] = useState(
    typeof document !== 'undefined' ? document.hidden : false
  );
  const [pendingMissionObjective, setPendingMissionObjective] = useState<string | null>(null);

  const launchMissionInWorkspace = useCallback((objective: string) => {
    setPendingMissionObjective(objective);
    setActiveNav('agent-workspace');
  }, []);

  const clearPendingMissionObjective = useCallback(() => {
    setPendingMissionObjective(null);
  }, []);

  const demoSequenceTimers = useRef<number[]>([]);
  const inactivityTimer = useRef<number | null>(null);
  const moodRef = useRef<CompanionMood>(companionMood);
  const personalityRef = useRef<PersonalityModeId>(personalityMode);

  // Persist local memory & preferences whenever state updates
  useEffect(() => {
    moodRef.current = companionMood;
  }, [companionMood]);

  // Persist local memory & preferences whenever state updates
  useEffect(() => {
    personalityRef.current = personalityMode;
  }, [personalityMode]);

  const theme = PERSONALITY_THEMES[personalityMode];
  const personalityConfig = PERSONALITY_CONFIGS[personalityMode];

  const smartGreeting = useMemo(
    () =>
      generateSmartGreeting({
        nickname: studentProfile.nickname,
        language: studentProfile.preferredLanguage,
        personality: personalityMode,
      }),
    [personalityMode, studentProfile.nickname, studentProfile.preferredLanguage]
  );

  // Persist unified study tasks & library artifacts
  // Persist local memory & preferences whenever state updates
  useEffect(() => {
    if (!authSession) return;
    saveAutopilotData(
      {
        schemaVersion: 1,
        tasks: studyTasks,
        artifacts: libraryArtifacts,
      },
      accountId
    );
  }, [studyTasks, libraryArtifacts, authSession, accountId]);

  const addStudyTask = useCallback(
    (task: Omit<StudyTask, 'id' | 'createdAt' | 'completed'>) => {
      setStudyTasks((prev) => [
        {
          ...task,
          id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          completed: false,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    },
    []
  );

  const addMultipleStudyTasks = useCallback((newTasks: StudyTask[]) => {
    setStudyTasks((prev) => {
      const existingIds = new Set(prev.map((t) => t.id));
      const existingProposalIds = new Set(
        prev.map((t) => t.proposalId).filter(Boolean)
      );
      const uniqueNew = newTasks.filter(
        (t) =>
          !existingIds.has(t.id) &&
          (!t.proposalId || !existingProposalIds.has(t.proposalId))
      );
      if (uniqueNew.length === 0) return prev;
      return [...uniqueNew, ...prev];
    });
  }, []);

  const updateStudyTask = useCallback((id: string, patch: Partial<StudyTask>) => {
    setStudyTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
    );
  }, []);

  const deleteStudyTask = useCallback((id: string) => {
    setStudyTasks((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const reorderStudyTask = useCallback((id: string, direction: 'up' | 'down') => {
    setStudyTasks((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, item);
      return copy;
    });
  }, []);

  const clearDemoStudyTasks = useCallback(() => {
    setStudyTasks((prev) => prev.filter((t) => !t.isDemo));
  }, []);

  const deleteLibraryArtifact = useCallback((id: string) => {
    setLibraryArtifacts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const reminders = useReminderScheduler({
    tasks: studyTasks,
    nickname: studentProfile.nickname || 'Mava',
    onUpdateTask: updateStudyTask,
    onSpeakReminder: (prompt) => {
      setCompanionMoodState('happy');
      voiceRef.current.speak(prompt);
    },
  });

  // Connect to local Python FastAPI companion WebSocket when available
  useEffect(() => {
    let disconnectWs: (() => void) | null = null;
    let active = true;

    const initBackend = async () => {
      const ok = await handsFreeClient.checkHealth();
      if (!active) return;
      setBackendOnline(ok);
      if (ok) {
        disconnectWs = handsFreeClient.connectStatusSocket(
          (snap) => {
            setHandsFreeStatus(snap);
            if (snap.status === 'listening') setCompanionMoodState('listening');
            else if (snap.status === 'processing') setCompanionMoodState('thinking');
            else if (snap.status === 'speaking') setCompanionMoodState('speaking');
            else if (snap.status === 'action_requested') setCompanionMoodState('success');
            else if (snap.status === 'error') setCompanionMoodState('error');
            else if (snap.status === 'waiting_wake' || snap.status === 'disabled') {
              setCompanionMoodState((curr) =>
                curr === 'listening' || curr === 'speaking' || curr === 'thinking'
                  ? 'idle'
                  : curr
              );
            }
          },
          () => {
            if (active) setBackendOnline(false);
          }
        );
      }
    };

    void initBackend();
    return () => {
      active = false;
      if (disconnectWs) disconnectWs();
    };
  }, []);

  // Persist local memory & preferences whenever state updates
  useEffect(() => {
    if (!authSession) return;
    savePersistedState(
      {
        schemaVersion: 1,
        studentProfile,
        personalityMode,
        selectedMood,
        worldPreset,
        homepageStyle,
        movementMode,
        chameleonSettings,
        easyModeSettings,
        speechLocale,
        voicePreferences,
        autoListenOnOpen,
        roomEnvironment,
        effectsIntensity,
        lowPerformanceMode,
        memoryEnabled,
        memories,
        conversationMessages,
        commandHistory,
      },
      accountId
    );
  }, [
    authSession,
    accountId,
    studentProfile,
    personalityMode,
    selectedMood,
    worldPreset,
    homepageStyle,
    movementMode,
    chameleonSettings,
    easyModeSettings,
    speechLocale,
    voicePreferences,
    autoListenOnOpen,
    roomEnvironment,
    effectsIntensity,
    lowPerformanceMode,
    memoryEnabled,
    memories,
    conversationMessages,
    commandHistory,
  ]);

  // Pause unnecessary animations when browser tab is hidden
  // Persist local memory & preferences whenever state updates
  useEffect(() => {
    const onVisibilityChange = () => {
      setIsTabHidden(document.hidden);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  const clearDemoTimers = useCallback(() => {
    demoSequenceTimers.current.forEach((id) => window.clearTimeout(id));
    demoSequenceTimers.current = [];
  }, []);

  const appendLog = useCallback(
    (source: string, message: string, level: ActivityLogEntry['level'] = 'demo') => {
      setActivityLogs((prev) => [
        {
          id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: formatNowTime(),
          source,
          message,
          level,
        },
        ...prev,
      ]);
    },
    []
  );

  const submitRef = useRef<(cmd?: string) => void>(() => {});

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const path = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    if (path.startsWith('/app/integrations')) {
      const connected = params.get('connected');
      if (connected) {
        setActiveNav('settings');
        setLastDemoNotice(`Connected ${connected.replace(/_/g, ' ')} successfully.`);
      }
      window.history.replaceState(null, '', '/');
    } else if (path.startsWith('/error/integration')) {
      const reason = params.get('reason') || 'integration_failed';
      setActiveNav('settings');
      setLastDemoNotice(`Integration could not be completed (${reason}).`);
      window.history.replaceState(null, '', '/');
    }
  }, []);

  useEffect(() => {
    if (!supabase) return;
    void syncSupabaseSession().then((sess) => {
      if (sess) {
        setAuthSession(sess);
        const persisted = loadPersistedState(sess.userId);
        setShowOnboarding(!persisted.studentProfile.onboardingCompleted);
      }
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        void syncSupabaseSession().then((mapped) => {
          if (mapped) setAuthSession(mapped);
        });
      }
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.agentxDesktop?.isElectron) return;
    const unsubStatus = window.agentxDesktop.onBackgroundVoiceStatus((st) => {
      setHandsFreeStatus((prev) => ({
        ...prev,
        status: st === 'LISTENING' ? 'waiting_wake' : 'disabled',
        handsFreeEnabled: st === 'LISTENING',
        isListening: st === 'LISTENING',
        isPaused: st !== 'LISTENING',
        errorMessage: st === 'LISTENING' ? null : prev.errorMessage,
      }));
    });
    const unsubError = window.agentxDesktop.onBackgroundVoiceError((errText) => {
      setLastDemoNotice(`Windows voice recognition error: ${errText}`);
      setHandsFreeStatus((prev) => ({
        ...prev,
        status: 'error',
        isListening: false,
        errorMessage: errText,
      }));
    });
    return () => {
      unsubStatus();
      unsubError();
    };
  }, []);

  const voice = useVoiceCommunication({
    speechLocale,
    preferredLanguage: studentProfile.preferredLanguage,
    preferredVoiceURI: voicePreferences.selectedVoiceURI,
    voiceByLocale: voicePreferences.voiceByLocale,
    speechRate: studentProfile.voiceRate ?? personalityConfig.speechPreferences.rate,
    speechPitch: studentProfile.voicePitch ?? personalityConfig.speechPreferences.pitch,
    speechVolume: voicePreferences.volume,
    slowerSpeech: easyModeSettings.slowerSpeech,
    onFinalTranscript: (transcript) => {
      lastInputSourceRef.current = 'voice';
      submitRef.current(transcript);
    },
    onListeningChange: (listening) => {
      mediaPlayerDuckRef.current(listening);
      if (listening) {
        clearDemoTimers();
        setCompanionMoodState('listening');
      } else {
        setCompanionMoodState((curr) => (curr === 'listening' ? 'idle' : curr));
      }
    },
    onWakeDetected: () => {
      clearDemoTimers();
      setCompanionMoodState('happy');
      const t = window.setTimeout(() => {
        setCompanionMoodState((curr) => (curr === 'happy' ? 'idle' : curr));
      }, 1100);
      demoSequenceTimers.current.push(t);
    },
    onSpeakingChange: (speaking) => {
      if (speaking) {
        setCompanionMoodState('speaking');
      } else {
        setCompanionMoodState((curr) => (curr === 'speaking' ? 'success' : curr));
        const t = window.setTimeout(() => {
          setCompanionMoodState((curr) => (curr === 'success' ? 'idle' : curr));
        }, 1100);
        demoSequenceTimers.current.push(t);
      }
    },
    onVoiceError: (msg) => {
      setCompanionMoodState('error');
      appendLog('VoiceEngine', msg, 'info');
      const t = window.setTimeout(() => {
        setCompanionMoodState((curr) => (curr === 'error' ? 'idle' : curr));
      }, 2200);
      demoSequenceTimers.current.push(t);
    },
  });

  const media = useMediaStreams();
  const mediaPlayer = useMediaPlayer({
    onStatusChange: (status) => {
      if (status === 'playing') {
        setCuteQuirk('dance');
        setCompanionMoodState('happy');
      } else if (status === 'loading') {
        setCuteQuirk('none');
        setCompanionMoodState('thinking');
      } else if (status === 'error' || status === 'autoplay_blocked') {
        setCuteQuirk('none');
        setCompanionMoodState('error');
      } else {
        setCuteQuirk('none');
        setCompanionMoodState((curr) =>
          curr === 'happy' || curr === 'thinking' || curr === 'error' ? 'idle' : curr
        );
      }
    },
  });
  const mediaPlayerDuckRef = useRef<(duck: boolean) => void>(() => {});
  useEffect(() => {
    mediaPlayerDuckRef.current = mediaPlayer.setVoiceDucking;
  }, [mediaPlayer.setVoiceDucking]);
  const missionController = useDemoMissionController();

  const voiceRef = useRef(voice);
  const autoListenRef = useRef(autoListenOnOpen);

  useEffect(() => {
    voiceRef.current = voice;
    autoListenRef.current = autoListenOnOpen;
  }, [voice, autoListenOnOpen]);

  useEffect(() => {
    let cancelled = false;
    const bootVoice = async () => {
      if (!authSession || showOnboarding || !autoListenRef.current) {
        return;
      }

      let micGranted = Boolean(
        typeof window !== 'undefined' && window.agentxDesktop?.isElectron
      );
      if (!micGranted) {
        try {
          if (navigator.permissions?.query) {
            const status = await navigator.permissions.query({
              name: 'microphone' as PermissionName,
            });
            micGranted = status.state === 'granted';
          }
        } catch {
          micGranted = false;
        }
      }

      if (cancelled) return;

      const v = voiceRef.current;
      if (micGranted) {
        v.enableHandsFreeSession();
      } else {
        v.setNeedsActivation(true);
      }
    };

    const delayTimer = window.setTimeout(() => {
      void bootVoice();
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(delayTimer);
    };
  }, []);

  const activateAgentXSession = useCallback(() => {
    setAutoListenOnOpen(true);
    voice.enableHandsFreeSession();
  }, [voice]);

  const startPythonHandsFree = useCallback(async () => {
    if (typeof window !== 'undefined' && window.agentxDesktop?.isElectron) {
      voice.enableHandsFreeSession();
      setHandsFreeStatus((prev) => ({
        ...prev,
        status: 'waiting_wake',
        handsFreeEnabled: true,
        isListening: true,
        isPaused: false,
        errorMessage: null,
      }));
      return;
    }

    voice.stopListening();

    try {
      const snap = await handsFreeClient.startHandsFree(
        personalityRef.current,
        easyModeSettings.slowerSpeech
      );
      setBackendOnline(true);
      setHandsFreeStatus(snap);
      if (snap.errorMessage) {
        setLastDemoNotice(snap.errorMessage);
      }
    } catch {
      setBackendOnline(false);
      setLastDemoNotice(
        'Local Python backend is offline. Start backend/main.py or use browser push-to-talk.'
      );
    }
  }, [easyModeSettings.slowerSpeech, voice]);

  const pausePythonHandsFree = useCallback(async () => {
    if (typeof window !== 'undefined' && window.agentxDesktop?.isElectron) {
      voice.disableHandsFreeSession();
      setHandsFreeStatus((prev) => ({
        ...prev,
        status: 'disabled',
        isPaused: true,
        isListening: false,
      }));
      return;
    }
    try {
      const snap = await handsFreeClient.pauseHandsFree();
      setHandsFreeStatus(snap);
    } catch {
      // ignore if offline
    }
  }, [voice]);

  const stopPythonHandsFree = useCallback(async () => {
    if (typeof window !== 'undefined' && window.agentxDesktop?.isElectron) {
      voice.disableHandsFreeSession();
      setHandsFreeStatus((prev) => ({
        ...prev,
        status: 'disabled',
        handsFreeEnabled: false,
        isListening: false,
      }));
      return;
    }
    try {
      const snap = await handsFreeClient.stopHandsFree();
      setHandsFreeStatus(snap);
    } catch {
      setHandsFreeStatus((prev) => ({
        ...prev,
        status: 'disabled',
        handsFreeEnabled: false,
        isListening: false,
      }));
    }
  }, [voice]);

  const stopPythonSpeaking = useCallback(async () => {
    voice.stopSpeaking();
    try {
      const snap = await handsFreeClient.stopSpeaking();
      setHandsFreeStatus(snap);
    } catch {
      // ignore
    }
  }, [voice]);

  // Celebratory robot reaction when a Demo Mission completes
  const prevMissionStatus = useRef(missionController.mission.status);
  // Persist local memory & preferences whenever state updates
  useEffect(() => {
    const nextStatus = missionController.mission.status;
    if (prevMissionStatus.current !== 'completed' && nextStatus === 'completed') {
      setCompanionMoodState('excited');
      const t = window.setTimeout(() => {
        setCompanionMoodState((curr) => (curr === 'excited' ? 'idle' : curr));
      }, 2400);
      demoSequenceTimers.current.push(t);
    }
    prevMissionStatus.current = nextStatus;
  }, [missionController.mission.status]);

  // Synchronize dynamic CSS custom properties whenever personality mode changes
  // Persist local memory & preferences whenever state updates
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--ax-accent', theme.accentHex);
    root.style.setProperty('--ax-accent-rgb', theme.accentRgb);
    root.style.setProperty('--ax-secondary', theme.secondaryHex);
    root.style.setProperty('--ax-secondary-rgb', theme.secondaryRgb);
    root.style.setProperty('--ax-glow', theme.glowRgba);
    root.style.setProperty('--ax-glow-soft', theme.glowSoftRgba);
    root.style.setProperty('--ax-border', theme.borderRgba);
  }, [theme]);

  // 60-second inactivity sleep + wake-up on user interaction
  // Persist local memory & preferences whenever state updates
  useEffect(() => {
    const scheduleSleep = () => {
      if (inactivityTimer.current !== null) {
        window.clearTimeout(inactivityTimer.current);
      }
      inactivityTimer.current = window.setTimeout(() => {
        if (moodRef.current === 'idle') {
          setCompanionMoodState('sleeping');
          appendLog('CompanionEngine', 'Entered sleepy idle state after 60s of inactivity.', 'info');
        }
      }, INACTIVITY_SLEEP_MS);
    };

    const handleUserActivity = () => {
      if (moodRef.current === 'sleeping') {
        setIsWakingUp(true);
        setCompanionMoodState('happy');
        appendLog('CompanionEngine', 'Woke up on user interaction.', 'info');
        window.setTimeout(() => {
          setIsWakingUp(false);
          setCompanionMoodState((curr) => (curr === 'happy' ? 'idle' : curr));
        }, 1200);
      }
      scheduleSleep();
    };

    scheduleSleep();

    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'keydown',
      'mousemove',
      'touchstart',
    ];
    events.forEach((ev) => window.addEventListener(ev, handleUserActivity, { passive: true }));

    return () => {
      if (inactivityTimer.current !== null) {
        window.clearTimeout(inactivityTimer.current);
      }
      events.forEach((ev) => window.removeEventListener(ev, handleUserActivity));
    };
  }, [appendLog]);

  // Persist local memory & preferences whenever state updates
  useEffect(() => {
    return () => clearDemoTimers();
  }, [clearDemoTimers]);

  const setCompanionMood = useCallback(
    (mood: CompanionMood) => {
      clearDemoTimers();
      setIsWakingUp(false);
      setCompanionMoodState(mood);
    },
    [clearDemoTimers]
  );

  const setSelectedMood = useCallback(
    (mood: UserMood) => {
      setSelectedMoodState(mood);
      const option = USER_MOOD_OPTIONS.find((m) => m.id === mood);
      if (option) {
        setCompanionMoodState(option.companionExpression);
        appendLog('MoodSelector', `User selected mood: ${option.label}.`, 'info');
        if (option.companionExpression !== 'sleeping' && option.companionExpression !== 'idle') {
          const t = window.setTimeout(() => {
            setCompanionMoodState((curr) =>
              curr === option.companionExpression ? 'idle' : curr
            );
          }, 1600);
          demoSequenceTimers.current.push(t);
        }
      }
    },
    [appendLog]
  );

  const updateStudentProfile = useCallback(
    (patch: Partial<StudentProfile>) => {
      setStudentProfile((prev) => ({ ...prev, ...patch }));
      appendLog('ProfileMemory', 'Updated local student profile preferences.', 'info');
    },
    [appendLog]
  );

  const addMemory = useCallback(
    (entry: { title: string; content: string; category: MemoryCategory }) => {
      const now = new Date().toISOString();
      setMemories((prev) => [
        {
          id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          title: entry.title.trim(),
          content: entry.content.trim(),
          category: entry.category,
          enabled: true,
          createdAt: now,
          updatedAt: now,
        },
        ...prev,
      ]);
      appendLog('LocalMemory', `Saved local memory: "${entry.title.trim()}".`, 'info');
    },
    [appendLog]
  );

  const updateMemory = useCallback(
    (
      id: string,
      patch: Partial<Pick<MemoryEntry, 'title' | 'content' | 'category' | 'enabled'>>
    ) => {
      const now = new Date().toISOString();
      setMemories((prev) =>
        prev.map((m) => (m.id === id ? { ...m, ...patch, updatedAt: now } : m))
      );
    },
    []
  );

  const deleteMemory = useCallback((id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const clearAllMemories = useCallback(() => {
    setMemories([]);
    appendLog('LocalMemory', 'Cleared all user-approved local memories.', 'info');
  }, [appendLog]);

  const triggerDemoState = useCallback(
    (mood: CompanionMood) => {
      clearDemoTimers();
      setIsWakingUp(false);
      setCompanionMoodState(mood);
      appendLog(
        'DemoSimulator',
        `Previewing "${mood}" companion state (Demo Mode — no backend execution).`,
        'demo'
      );

      if (mood !== 'idle' && mood !== 'sleeping' && mood !== 'listening') {
        const t = window.setTimeout(() => {
          setCompanionMoodState('idle');
        }, 2400);
        demoSequenceTimers.current.push(t);
      }
    },
    [appendLog, clearDemoTimers]
  );

  const setPersonalityMode = useCallback(
    (mode: PersonalityModeId) => {
      clearDemoTimers();
      setPersonalityModeState(mode);
      setIsSwitchingPersonality(true);
      const nextTheme = PERSONALITY_THEMES[mode];
      const nextGreeting = generateSmartGreeting({
        nickname: studentProfile.nickname,
        language: studentProfile.preferredLanguage,
        personality: mode,
      });

      setCompanionMoodState('happy');
      setConversationMessages((prev) => [
        ...prev,
        {
          id: `msg-mode-${Date.now()}`,
          role: 'companion',
          text: nextGreeting,
          timestamp: formatNowTime(),
          mode,
          isDemo: true,
        },
      ]);
      appendLog(
        'ThemeEngine',
        `Switched personality to ${nextTheme.name} (${nextTheme.colorName} · ${nextTheme.motionProfile.expressionTone}).`,
        'info'
      );
      const t = window.setTimeout(() => {
        setIsSwitchingPersonality(false);
        setCompanionMoodState((curr) => (curr === 'happy' ? 'idle' : curr));
      }, 1300);
      demoSequenceTimers.current.push(t);
    },
    [appendLog, clearDemoTimers, studentProfile.nickname, studentProfile.preferredLanguage]
  );

  const enterLiveMode = useCallback(() => {
    setIsLiveMode(true);
    setCompanionMoodState('happy');
    appendLog('AgentX Live', 'Entered immersive AgentX Live companion mode.', 'info');
    const t = window.setTimeout(() => {
      setCompanionMoodState((curr) => (curr === 'happy' ? 'idle' : curr));
    }, 1400);
    demoSequenceTimers.current.push(t);
  }, [appendLog]);

  const exitLiveMode = useCallback(() => {
    voice.stopListening();
    voice.stopSpeaking();
    media.stopAllStreams();
    setIsLiveMode(false);
    setCompanionMoodState('idle');
    appendLog('AgentX Live', 'Exited AgentX Live mode and cleaned up active streams.', 'info');
  }, [appendLog, media, voice]);

  // Global Escape handler: closes the topmost active overlay or workspace
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendingLaunchResult) {
        setPendingLaunchResult(null);
        return;
      }
      if (dailyAssistantOpen) {
        setDailyAssistantOpen(false);
        return;
      }
      if (mediLensOpen) {
        setMediLensOpen(false);
        return;
      }
      if (visionOpen) {
        setVisionOpen(false);
        return;
      }
      if (scamGuardOpen) {
        setScamGuardOpen(false);
        return;
      }
      if (isPlanMyDayOpen) {
        setPlanMyDayOpen(false);
        return;
      }
      if (smartWorkspace) {
        setSmartWorkspace(null);
        return;
      }
      if (mediaPlayer.isOpen && !mediaPlayer.isMinimized) {
        mediaPlayer.setIsMinimized(true);
        return;
      }
      if (isLiveMode) {
        exitLiveMode();
        return;
      }
      if (isStudioFullscreen) {
        setIsStudioFullscreen(false);
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    pendingLaunchResult,
    dailyAssistantOpen,
    mediLensOpen,
    visionOpen,
    scamGuardOpen,
    isPlanMyDayOpen,
    smartWorkspace,
    mediaPlayer,
    isLiveMode,
    exitLiveMode,
    isStudioFullscreen,
  ]);

  const enterStudioFullscreen = useCallback(() => {
    setIsStudioFullscreen(true);
    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }, []);

  const exitStudioFullscreen = useCallback(() => {
    setIsStudioFullscreen(false);
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  // Sync fullscreen state when exited via browser UI
  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsStudioFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  const updateChameleonSettings = useCallback((patch: Partial<ChameleonSettings>) => {
    setChameleonSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateEasyModeSettings = useCallback((patch: Partial<EasyModeSettings>) => {
    setEasyModeSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateVoicePreferences = useCallback((patch: Partial<VoicePreferences>) => {
    setVoicePreferences((prev) => ({ ...prev, ...patch }));
  }, []);

  const dismissPendingLaunch = useCallback(() => {
    setPendingLaunchResult(null);
  }, []);

  const dismissSmartWorkspace = useCallback(() => {
    setSmartWorkspace(null);
  }, []);

  const openScamGuard = useCallback(() => {
    setPlanMyDayOpen(false);
    setSmartWorkspace(null);
    setVisionOpen(false);
    setDailyAssistantOpen(false);
    setMediLensOpen(false);
    mediaPlayer.setIsMinimized(true);
    setActiveNav('command-center');
    setScamGuardOpen(true);
  }, [mediaPlayer]);

  const openVisionWorkspace = useCallback(
    (hint: 'screen' | 'camera' | null = null) => {
      setPlanMyDayOpen(false);
      setSmartWorkspace(null);
      setScamGuardOpen(false);
      setDailyAssistantOpen(false);
      setMediLensOpen(false);
      mediaPlayer.setIsMinimized(true);
      setVisionHintAction(hint);
      setActiveNav('command-center');
      setVisionOpen(true);
    },
    [mediaPlayer]
  );

  const openDailyAssistant = useCallback(() => {
    setPlanMyDayOpen(false);
    setSmartWorkspace(null);
    setScamGuardOpen(false);
    setVisionOpen(false);
    setMediLensOpen(false);
    mediaPlayer.setIsMinimized(true);
    setActiveNav('command-center');
    setDailyAssistantOpen(true);
  }, [mediaPlayer]);

  const openMediLens = useCallback(
    (hint: MediLensActionHint = 'overview') => {
      setPlanMyDayOpen(false);
      setSmartWorkspace(null);
      setScamGuardOpen(false);
      setVisionOpen(false);
      setDailyAssistantOpen(false);
      mediaPlayer.setIsMinimized(true);
      setMediLensHintAction(hint);
      setActiveNav('command-center');
      setMediLensOpen(true);
    },
    [mediaPlayer]
  );

  const confirmPendingReminder = useCallback(() => {
    if (!pendingReminderDraft) return;
    const draft = pendingReminderDraft;
    const createdId = `rem-task-${Date.now()}`;
    const newTask: StudyTask = {
      id: createdId,
      title: draft.title,
      subject: 'Reminder',
      priority: 'high',
      deadline: draft.deadline,
      daySlot: 'Tue',
      startTime: draft.scheduledTime,
      endTime: draft.scheduledTime,
      durationMinutes: Math.max(1, Math.round(draft.delaySeconds / 60)),
      reminderEnabled: true,
      isDemo: draft.isTestSeconds,
      completed: false,
      createdAt: new Date().toISOString(),
    };
    setStudyTasks((prev) => [newTask, ...prev]);
    setPendingReminderDraft(null);
    setCompanionMoodState('success');
    const confirmMsg = `Reminder saved for "${draft.title}" (${draft.scheduledTime}).`;
    setLastDemoNotice(confirmMsg);
    voice.speak(confirmMsg);

    if (draft.isTestSeconds) {
      const t = window.setTimeout(() => {
        reminders.triggerReminderForTask(newTask, true);
      }, draft.delaySeconds * 1000);
      demoSequenceTimers.current.push(t);
    }

    const resetT = window.setTimeout(() => {
      setCompanionMoodState((curr) => (curr === 'success' ? 'idle' : curr));
    }, 1500);
    demoSequenceTimers.current.push(resetT);
  }, [pendingReminderDraft, reminders, voice]);

  const cancelPendingReminder = useCallback(() => {
    setPendingReminderDraft(null);
    setLastDemoNotice('Reminder cancelled.');
  }, []);

  const toggleSidebar = useCallback(() => {
    setIsSidebarCollapsed((prev) => !prev);
  }, []);

  const submitDemoCommand = useCallback(
    (rawCommand?: string) => {
      const text = (rawCommand ?? commandInput).trim();
      if (!text) {
        triggerDemoState('confused');
        setLastDemoNotice('Empty command — enter a prompt to continue.');
        return;
      }

      clearDemoTimers();
      const activeMode = personalityRef.current;
      const nowTime = formatNowTime();

      if (!rawCommand) {
        setCommandInput('');
      }

      // Handle voice responses to an active due reminder or follow-up prompt
      const activeRem = reminders.activeReminder || reminders.activeFollowUp;
      if (activeRem) {
        const lower = text.toLowerCase();
        const targetTask = studyTasks.find((t) => t.id === activeRem.taskId);
        if (/^(?:yes|i\s+have\s+completed\s+it|completed|done)$/i.test(lower)) {
          if (targetTask) reminders.completeTaskOrAdvanceRecurring(targetTask);
          const msg = `Marked "${activeRem.taskTitle}" as completed.`;
          setLastDemoNotice(msg);
          setCompanionMoodState('celebrating');
          voice.speak(msg);
          return;
        }
        if (/^(?:no|not\s+yet)$/i.test(lower)) {
          reminders.dismissFollowUp();
          const msg = `No problem. Open Daily Assistant if you want to reschedule "${activeRem.taskTitle}".`;
          setLastDemoNotice(msg);
          voice.speak(msg);
          return;
        }
        const snoozeMatch = lower.match(/(?:remind\s+me\s+later|snooze(?:\s+(\d+)\s*min)?)/i);
        if (snoozeMatch) {
          const mins = snoozeMatch[1] ? Number(snoozeMatch[1]) : 10;
          reminders.snoozeReminder(activeRem.taskId, mins);
          const msg = `Snoozed "${activeRem.taskTitle}" for ${mins} minutes.`;
          setLastDemoNotice(msg);
          voice.speak(msg);
          return;
        }
        if (/^cancel\s+this\s+reminder$/i.test(lower)) {
          deleteStudyTask(activeRem.taskId);
          reminders.dismissReminder();
          reminders.dismissFollowUp();
          const msg = `Cancelled reminder "${activeRem.taskTitle}".`;
          setLastDemoNotice(msg);
          voice.speak(msg);
          return;
        }
      }

      const result = routeCommand(text, {
        pendingClarification,
        onClearClarification: () => {
          setPendingClarification(null);
        },
        onAskClarification: (intent) => {
          if (
            intent.kind === 'music_source_choice' &&
            preferredMusicSourceRef.current !== null
          ) {
            if (preferredMusicSourceRef.current === 'online') {
              const res = routeCommand('Search trending music on YouTube', {
                pendingClarification: null,
                onClearClarification: () => setPendingClarification(null),
                onAskClarification: () => {},
                onSetFollowupContext: () => {},
                onStandaloneWake: () => {},
                onStopAll: () => {},
                onRepeatLast: () => {},
                onAppLaunchOutcome: () => {},
                onSearchOutcome: (searchRes) => {
                  setSmartWorkspace({
                    category: 'video_search',
                    title: searchRes.label,
                    query: searchRes.query,
                    provider: searchRes.provider,
                    url: searchRes.url,
                    note: 'Using your online music preference for this session.',
                  });
                },
                onDesktopUnavailable: () => {},
                onMediaControl: () => {},
                onSetMovementMode: () => {},
                onResetRobotPosition: () => {},
                onProposeReminder: () => {},
                onShowTasks: () => {},
                onCompleteLastReminder: () => {},
                onMoveLastReminderTomorrow: () => {},
                onCancelLastReminder: () => {},
                onOpenPlanMyDay: () => {},
                onNavigate: () => {},
                onEnterLive: () => {},
                onSetHomepageStyle: () => {},
                onEnableEasyMode: () => {},
                onOpenScamGuard: () => {},
                onOpenVision: () => {},
                onOpenMediLens: () => {},
                onOpenDailyAssistant: () => {},
                onDailyBriefing: () => {},
                onSaveConfirmedReminder: () => {},
                onSpeakAndNotice: (m) => voice.speak(m),
                onAiFallback: () => {},
              });
              void res;
              return;
            }
          }

          setPendingClarification(intent);
          setLastDemoNotice(intent.prompt);
          setCompanionMoodState('curious');
          setConversationMessages((prev) => [
            ...prev,
            {
              id: `msg-u-${Date.now()}`,
              role: 'user',
              text,
              timestamp: nowTime,
              mode: activeMode,
              isDemo: false,
            },
            {
              id: `msg-a-${Date.now() + 1}`,
              role: 'companion',
              text: intent.prompt,
              timestamp: nowTime,
              mode: activeMode,
              isDemo: false,
            },
          ]);
          voice.speak(intent.prompt, 'followup_listening');
        },
        onSetFollowupContext: (intent) => {
          setPendingClarification(intent);
        },
        onRepeatLast: () => {
          voice.repeatLastResponse();
        },
        onStandaloneWake: () => {
          setCompanionMoodState('happy');
          const reply = getWakeResponseByLanguage(
            studentProfile.preferredLanguage,
            speechLocale
          );
          setLastDemoNotice(reply);
          voice.speak(reply, 'command_listening');
          const t = window.setTimeout(() => {
            setCompanionMoodState((curr) => (curr === 'happy' ? 'idle' : curr));
          }, 1100);
          demoSequenceTimers.current.push(t);
        },
        onStopAll: () => {
          voice.disableHandsFreeSession();
          clearDemoTimers();
          setCompanionMoodState('idle');
          if (authSession?.mode === 'authenticated' && isSupabaseConfigured()) {
            void cancelAgentTask({ cancelAll: true });
            if (activeExecutionPlan?.id) {
              void companionPlanCancel(activeExecutionPlan.id);
              setActiveExecutionPlan(null);
            }
          }
        },
        onAppLaunchOutcome: (launchRes) => {
          setSmartWorkspace(null);
          setCommandDiagnostic({
            recognizedTranscript: text,
            parsedIntent: `app_launch (${launchRes.appId})`,
            selectedHandler: window.agentxDesktop?.isElectron
              ? 'Electron shell.openExternal'
              : 'Web appLauncher',
            desktopBridgeAvailable: Boolean(window.agentxDesktop?.isElectron),
            executionResult: launchRes.confirmed ? `Opened ${launchRes.label}` : 'Fallback shown',
            errorMessage: launchRes.popupBlocked ? 'Popup blocked' : null,
          });
          if (!launchRes.confirmed || launchRes.popupBlocked) {
            setPendingLaunchResult(launchRes);
          } else {
            setPendingLaunchResult(null);
            setCompanionMoodState('excited');
            const t = window.setTimeout(() => {
              setCompanionMoodState((curr) => (curr === 'excited' ? 'idle' : curr));
            }, 1000);
            demoSequenceTimers.current.push(t);
          }
          appendLog(
            'AppLauncher',
            launchRes.confirmed
              ? `Opened ${launchRes.label} (${launchRes.url}).`
              : `Fallback open button shown for ${launchRes.label} (${launchRes.url}).`,
            'info'
          );
        },
        onSearchOutcome: (searchRes) => {
          if (pendingClarification?.kind === 'music_source_choice') {
            preferredMusicSourceRef.current = 'online';
          }
          setPlanMyDayOpen(false);
          mediaPlayer.setIsMinimized(true);

          if (
            searchRes.provider === 'youtube' &&
            searchRes.position !== undefined &&
            authSession?.mode === 'authenticated' &&
            isSupabaseConfigured()
          ) {
            void searchYouTubeBackend({
              query: searchRes.query,
              position: searchRes.position,
              maxResults: 5,
            }).then((ytRes) => {
              if (ytRes.ok && ytRes.data.selectedVideo?.url) {
                const video = ytRes.data.selectedVideo;
                setSmartWorkspace({
                  category: 'video_search',
                  title: video.title || searchRes.label,
                  query: searchRes.query,
                  provider: 'youtube',
                  url: video.url,
                  note: `Playing "${video.title || searchRes.query}" from YouTube.`,
                });
                void mediaPlayer.loadYouTubeVideo(video.url!);
                voice.speak(`Playing ${video.title || searchRes.query}.`);
              } else {
                setSmartWorkspace({
                  category: 'video_search',
                  title: searchRes.label,
                  query: searchRes.query,
                  provider: 'youtube',
                  url: searchRes.url,
                  note: 'Search results ready in your browser.',
                });
              }
            });
            return;
          }

          setSmartWorkspace({
            category:
              searchRes.provider === 'youtube'
                ? 'video_search'
                : searchRes.provider === 'google_news'
                ? 'news'
                : 'web_search',
            title: searchRes.label,
            query: searchRes.query,
            provider: searchRes.provider,
            url: searchRes.url,
            note: searchRes.confirmed
              ? 'Search results opened in your browser. Refine or reopen anytime below.'
              : 'Browser blocked automatic popup. Use the Open button below.',
          });

          if (!searchRes.confirmed || searchRes.popupBlocked) {
            setPendingLaunchResult({
              appId: 'custom_domain',
              label: searchRes.label,
              url: searchRes.url,
              confirmed: false,
              popupBlocked: true,
            });
          } else {
            setPendingLaunchResult(null);
          }
          appendLog(
            'WebSearch',
            searchRes.confirmed
              ? `Opened ${searchRes.label} (${searchRes.url}).`
              : `Fallback button shown for ${searchRes.label} (${searchRes.url}).`,
            'info'
          );
        },
        onDesktopUnavailable: (payload, label) => {
          const bridge = typeof window !== 'undefined' ? window.agentxDesktop : undefined;
          if (bridge?.isElectron) {
            if (payload.type === 'application_launch') {
              const target = payload.normalizedId || payload.appName || label;
              void bridge.launchApp(target).then(async (res) => {
                if (!res.ok) {
                  await bridge.discoverApps();
                  const retry = await bridge.launchApp(target);
                  if (retry.ok) {
                    const okMsg = `Opened ${retry.name || label}.`;
                    setLastDemoNotice(okMsg);
                    setCompanionMoodState('excited');
                    setCommandDiagnostic({
                      recognizedTranscript: text,
                      parsedIntent: `desktop_action (${target})`,
                      selectedHandler: 'Electron launchApp (Start Menu)',
                      desktopBridgeAvailable: true,
                      executionResult: okMsg,
                      errorMessage: null,
                    });
                    voice.speak(okMsg);
                    return;
                  }
                  const errMsg = retry.message || retry.error || `Could not open ${label}.`;
                  setLastDemoNotice(errMsg);
                  setCompanionMoodState('confused');
                  setCommandDiagnostic({
                    recognizedTranscript: text,
                    parsedIntent: `desktop_action (${target})`,
                    selectedHandler: 'Electron launchApp',
                    desktopBridgeAvailable: true,
                    executionResult: 'Failed',
                    errorMessage: errMsg,
                  });
                  voice.speak(errMsg);
                  return;
                }
                const okMsg = `Opened ${res.name || label}.`;
                setLastDemoNotice(okMsg);
                setCompanionMoodState('excited');
                setCommandDiagnostic({
                  recognizedTranscript: text,
                  parsedIntent: `desktop_action (${target})`,
                  selectedHandler: 'Electron launchApp (Builtin/Index)',
                  desktopBridgeAvailable: true,
                  executionResult: okMsg,
                  errorMessage: null,
                });
                voice.speak(okMsg);
              });
              return;
            }
            if (payload.type === 'folder_open') {
              void bridge.openFolder(payload.folderName).then((res) => {
                const msg = res.ok ? `Opened ${label}.` : res.error || `Could not open ${label}.`;
                setLastDemoNotice(msg);
                setCommandDiagnostic({
                  recognizedTranscript: text,
                  parsedIntent: `desktop_action (folder:${payload.folderName})`,
                  selectedHandler: 'Electron openFolder',
                  desktopBridgeAvailable: true,
                  executionResult: res.ok ? msg : 'Failed',
                  errorMessage: res.ok ? null : msg,
                });
                voice.speak(msg);
              });
              return;
            }
          }

          const msg = `Opening ${label} requires the Windows desktop companion, which isn't connected right now.`;
          setLastDemoNotice(msg);
          setCompanionMoodState('confused');
          setCommandDiagnostic({
            recognizedTranscript: text,
            parsedIntent: `desktop_action (${payload.type})`,
            selectedHandler: 'Desktop unavailable fallback',
            desktopBridgeAvailable: Boolean(bridge?.isElectron),
            executionResult: 'Unavailable in browser',
            errorMessage: msg,
          });
          setConversationMessages((prev) => [
            ...prev,
            {
              id: `msg-u-${Date.now()}`,
              role: 'user',
              text,
              timestamp: nowTime,
              mode: activeMode,
              isDemo: false,
            },
            {
              id: `msg-a-${Date.now() + 1}`,
              role: 'companion',
              text: msg,
              timestamp: nowTime,
              mode: activeMode,
              isDemo: false,
            },
          ]);
          appendLog('DesktopCompanion', msg, 'info');
          voice.speak(msg);
          const t = window.setTimeout(() => {
            setCompanionMoodState((curr) => (curr === 'confused' ? 'idle' : curr));
          }, 1800);
          demoSequenceTimers.current.push(t);
        },
        onMediaControl: (cmd) => {
          const respondMedia = (msg: string, nextPhase?: 'followup_listening') => {
            setLastDemoNotice(msg);
            setConversationMessages((prev) => [
              ...prev,
              {
                id: `msg-u-${Date.now()}`,
                role: 'user',
                text,
                timestamp: nowTime,
                mode: activeMode,
                isDemo: false,
              },
              {
                id: `msg-a-${Date.now() + 1}`,
                role: 'companion',
                text: msg,
                timestamp: nowTime,
                mode: activeMode,
                isDemo: false,
              },
            ]);
            voice.speak(msg, nextPhase);
          };

          switch (cmd.action) {
            case 'open_media_center':
              setPlanMyDayOpen(false);
              mediaPlayer.setIsOpen(true);
              mediaPlayer.setIsMinimized(false);
              respondMedia('Opened AgentX Media Center.');
              break;
            case 'play_my_music':
              if (cmd.query === 'local_confirmed') {
                preferredMusicSourceRef.current = 'local';
              }
              setPlanMyDayOpen(false);
              setSmartWorkspace(null);
              mediaPlayer.setIsOpen(true);
              mediaPlayer.setIsMinimized(false);
              if (mediaPlayer.localTracks.length === 0) {
                respondMedia(
                  'Opened Media Center. Add audio or video files from your device to play them.'
                );
              } else {
                const prompt = 'Which song from your library?';
                setPendingClarification({
                  kind: 'local_track_pick',
                  prompt,
                  expiresAt: Date.now() + 60000,
                });
                respondMedia(prompt, 'followup_listening');
              }
              break;
            case 'play_local_track': {
              const match = mediaPlayer.findMatchingTrack(cmd.query || '');
              if (match) {
                setPlanMyDayOpen(false);
                mediaPlayer.setIsMinimized(false);
                void mediaPlayer.playLocalTrack(match.id);
                respondMedia(`Playing ${match.cleanTitle}.`);
              } else if (mediaPlayer.localTracks.length === 0) {
                setPlanMyDayOpen(false);
                mediaPlayer.setIsOpen(true);
                mediaPlayer.setIsMinimized(false);
                respondMedia(
                  'Your local library is empty. Add your music files in Media Center first.'
                );
              } else {
                respondMedia(
                  `I couldn't find "${cmd.query}" in your selected library.`
                );
              }
              break;
            }
            case 'play_youtube_url':
              setPlanMyDayOpen(false);
              void mediaPlayer.loadYouTubeVideo(cmd.query || '');
              respondMedia('Loading YouTube video in Media Center.');
              break;
            case 'pause':
              mediaPlayer.pause();
              respondMedia('Paused playback.');
              break;
            case 'resume':
              void mediaPlayer.resume();
              respondMedia('Resuming playback.');
              break;
            case 'stop':
              mediaPlayer.stop();
              respondMedia('Stopped playback.');
              break;
            case 'next':
              mediaPlayer.nextTrack();
              break;
            case 'previous':
              mediaPlayer.previousTrack();
              break;
            case 'seek_forward':
              mediaPlayer.seekBy(10);
              break;
            case 'seek_backward':
              mediaPlayer.seekBy(-10);
              break;
            case 'volume_up':
              mediaPlayer.adjustVolume(15);
              break;
            case 'volume_down':
              mediaPlayer.adjustVolume(-15);
              break;
            case 'mute':
              mediaPlayer.toggleMute(true);
              break;
            case 'unmute':
              mediaPlayer.toggleMute(false);
              break;
            case 'toggle_repeat':
              mediaPlayer.setRepeat(!mediaPlayer.repeat);
              break;
            case 'toggle_shuffle':
              mediaPlayer.setShuffle(!mediaPlayer.shuffle);
              break;
          }
        },
        onSetMovementMode: (mode) => {
          setMovementMode(mode);
          appendLog('Movement', `Set robot movement mode to ${mode}.`, 'info');
        },
        onResetRobotPosition: () => {
          setMovementMode((prev) => {
            const restore = prev === 'calm' ? 'follow-me' : prev;
            window.setTimeout(() => setMovementMode(restore), 50);
            return 'calm';
          });
        },
        onProposeReminder: (draft) => {
          setPendingReminderDraft(draft);
        },
        onShowTasks: () => {
          const pending = studyTasks.filter((t) => !t.completed);
          const summary =
            pending.length === 0
              ? 'You have no pending tasks right now.'
              : `You have ${pending.length} pending tasks: ${pending
                  .slice(0, 3)
                  .map((t) => t.title)
                  .join(', ')}.`;
          setLastDemoNotice(summary);
          voice.speak(summary);
          setPlanMyDayOpen(true);
        },
        onCompleteLastReminder: () => {
          const pending = studyTasks.filter((t) => !t.completed && !t.isDemo);
          if (pending.length === 0) {
            voice.speak('There are no active reminders to complete.');
            return;
          }
          const target = pending[pending.length - 1];
          updateStudyTask(target.id, { completed: true });
          const msg = `Marked "${target.title}" as completed.`;
          setLastDemoNotice(msg);
          voice.speak(msg);
        },
        onMoveLastReminderTomorrow: () => {
          const pending = studyTasks.filter((t) => !t.completed && !t.isDemo);
          if (pending.length === 0) {
            voice.speak('There are no active reminders to move.');
            return;
          }
          const target = pending[pending.length - 1];
          const tomorrow = new Date();
          tomorrow.setDate(tomorrow.getDate() + 1);
          const yyyy = tomorrow.getFullYear();
          const mm = String(tomorrow.getMonth() + 1).padStart(2, '0');
          const dd = String(tomorrow.getDate()).padStart(2, '0');
          const nextDate = `${yyyy}-${mm}-${dd}`;
          const nextTime = target.startTime || '09:00';
          updateStudyTask(target.id, {
            deadline: nextDate,
            startTime: nextTime,
            dueAtIso: new Date(`${nextDate}T${nextTime}:00`).toISOString(),
            reminderTriggeredAt: undefined,
            snoozedUntil: undefined,
          });
          const msg = `Moved "${target.title}" to tomorrow (${nextDate}) at ${nextTime}.`;
          setLastDemoNotice(msg);
          voice.speak(msg);
        },
        onCancelLastReminder: () => {
          const pending = studyTasks.filter((t) => !t.completed && !t.isDemo);
          if (pending.length === 0) {
            voice.speak('There are no active reminders to cancel.');
            return;
          }
          const target = pending[pending.length - 1];
          deleteStudyTask(target.id);
          const msg = `Cancelled reminder "${target.title}".`;
          setLastDemoNotice(msg);
          voice.speak(msg);
        },
        onOpenPlanMyDay: () => {
          setActiveNav('command-center');
          setPlanMyDayOpen(true);
        },
        onNavigate: (nav) => {
          setActiveNav(nav);
        },
        onEnterLive: () => {
          enterLiveMode();
        },
        onSetHomepageStyle: (style) => {
          setHomepageStyle(style);
        },
        onEnableEasyMode: () => {
          updateEasyModeSettings({ enabled: true });
        },
        onMinimizeAgentX: () => {
          if (window.agentxDesktop?.isElectron) {
            void window.agentxDesktop.minimizeMainWindow();
            setCommandDiagnostic({
              recognizedTranscript: text,
              parsedIntent: 'minimize_agentx',
              selectedHandler: 'Electron minimizeMainWindow',
              desktopBridgeAvailable: true,
              executionResult: 'Minimised dashboard; floating robot active',
              errorMessage: null,
            });
          } else {
            setLastDemoNotice('Window minimise is only available in the Windows desktop app.');
          }
        },
        onSwitchFamilyProfile: (profile) => {
          updateStudentProfile({
            userType: familyProfileToUserType(profile),
            ...(profile === 'senior' ? { voiceRate: 0.84 } : {}),
          });
          if (profile === 'senior') {
            updateEasyModeSettings({ enabled: true, slowerSpeech: true });
          }
        },
        onSetAccessibilityFlag: (flag) => {
          if (flag === 'large_text') {
            updateEasyModeSettings({ enabled: true });
          } else if (flag === 'slow_speech') {
            updateEasyModeSettings({ slowerSpeech: true });
            updateStudentProfile({ voiceRate: 0.84 });
          }
        },
        onOpenScamGuard: () => {
          openScamGuard();
        },
        onOpenVision: (hint) => {
          openVisionWorkspace(hint ?? null);
        },
        onOpenMediLens: (hint) => {
          openMediLens(hint ?? 'overview');
        },
        onOpenDailyAssistant: () => {
          openDailyAssistant();
        },
        onDailyBriefing: () => {
          const personal = studyTasks.filter((t) => !t.isDemo);
          const summary = generateDailyBriefing(personal);
          setLastDemoNotice(summary.spokenSummary);
          openDailyAssistant();
          voice.speak(summary.spokenSummary);
        },
        onSaveConfirmedReminder: (parsed) => {
          addStudyTask({
            title: parsed.title,
            subject: 'Reminder',
            priority: 'medium',
            deadline: parsed.deadline,
            daySlot: 'Mon',
            startTime: parsed.startTime,
            dueAtIso: parsed.dueAtIso,
            reminderEnabled: true,
            recurrence: parsed.recurrence ?? 'none',
            recurrenceWeekday: parsed.recurrenceWeekday,
            isDemo: false,
          });
          setCompanionMoodState('happy');
        },
        onSpeakAndNotice: (msg, isErr) => {
          setLastDemoNotice(msg);
          setCompanionMoodState(isErr ? 'error' : 'success');
          setConversationMessages((prev) => [
            ...prev,
            {
              id: `msg-u-${Date.now()}`,
              role: 'user',
              text,
              timestamp: nowTime,
              mode: activeMode,
              isDemo: false,
            },
            {
              id: `msg-a-${Date.now() + 1}`,
              role: 'companion',
              text: msg,
              timestamp: nowTime,
              mode: activeMode,
              isDemo: false,
            },
          ]);
          voice.speak(msg);
          const t = window.setTimeout(() => {
            setCompanionMoodState((curr) =>
              curr === 'success' || curr === 'error' ? 'idle' : curr
            );
          }, 1600);
          demoSequenceTimers.current.push(t);
        },
        onAiFallback: (fallbackText) => {
          setIntelligencePhase('understanding');
          const requestedLang = detectRequestedLanguageSwitch(fallbackText);
          const effectiveLang = requestedLang ?? studentProfile.preferredLanguage;
          if (requestedLang) {
            updateStudentProfile({ preferredLanguage: requestedLang });
            setSpeechLocale(
              requestedLang === 'te'
                ? 'te-IN'
                : requestedLang === 'hi'
                ? 'hi-IN'
                : 'en-IN'
            );
          }

          const followup = resolveContextualFollowup(fallbackText, conversationMemory);
          const clar = evaluateClarification(
            followup.resolvedPrompt,
            clarificationSession
          );

          if (clar.needsClarification && clar.session) {
            setClarificationSession(clar.session);
            setIntelligencePhase('clarifying');
            const q = clar.session.currentQuestion;
            setLastDemoNotice(q);
            setConversationMessages((prev) => [
              ...prev,
              {
                id: `msg-u-${Date.now()}`,
                role: 'user',
                text: fallbackText,
                timestamp: nowTime,
                mode: activeMode,
                isDemo: false,
              },
              {
                id: `msg-a-${Date.now() + 1}`,
                role: 'companion',
                text: q,
                timestamp: nowTime,
                mode: activeMode,
                isDemo: false,
              },
            ]);
            setCompanionMoodState('curious');
            voice.speak(q, 'followup_listening');
            return;
          }

          setClarificationSession(null);
          setIntelligencePhase('researching');
          setCompanionMoodState('thinking');

          if (authSession?.mode === 'authenticated' && isSupabaseConfigured()) {
            void invokeAgentCommand({
              command: followup.resolvedPrompt,
              conversationId: backendConversationId,
              inputSource: lastInputSourceRef.current,
            })
              .then((res) => {
                lastInputSourceRef.current = 'text';
                if (!res.ok) {
                  setCompanionMoodState('error');
                  setLastDemoNotice(res.error);
                  voice.speak(res.error);
                  return;
                }
                const data = res.data;
                setBackendConversationId(data.conversationId);
                if (data.status === 'waiting_for_approval' && data.approvalId) {
                  setPendingBackendApproval({
                    approvalId: data.approvalId,
                    taskId: data.taskId,
                    summary: data.summary,
                    status: 'pending',
                  });
                  if (supabase) {
                    void supabase
                      .from('approvals')
                      .select(
                        'id, task_id, action_name, provider, risk_level, proposed_payload, status, expires_at'
                      )
                      .eq('id', data.approvalId)
                      .maybeSingle()
                      .then(({ data: row }) => {
                        if (row) {
                          setPendingBackendApproval({
                            approvalId: String(row.id),
                            taskId: String(row.task_id ?? data.taskId),
                            summary: data.summary,
                            actionName: row.action_name ? String(row.action_name) : undefined,
                            provider: row.provider ? String(row.provider) : undefined,
                            riskLevel:
                              typeof row.risk_level === 'number' ? row.risk_level : undefined,
                            proposedPayload:
                              row.proposed_payload && typeof row.proposed_payload === 'object'
                                ? (row.proposed_payload as Record<string, unknown>)
                                : undefined,
                            status: row.status ? String(row.status) : 'pending',
                            expiresAt: row.expires_at ? String(row.expires_at) : undefined,
                          });
                        }
                      });
                  }
                  setCompanionMoodState('curious');
                } else if (data.status === 'waiting_for_credentials') {
                  setCompanionMoodState('confused');
                } else if (data.status === 'partially_completed') {
                  setCompanionMoodState('confused');
                } else if (data.status === 'cancelled') {
                  setCompanionMoodState('idle');
                } else if (data.status === 'completed') {
                  setCompanionMoodState('success');
                } else {
                  setCompanionMoodState('idle');
                }

                setSmartWorkspace({
                  category: 'study_assistant',
                  title: fallbackText,
                  note: data.summary,
                  url: data.openUrls?.[0]?.url,
                });
                setLastDemoNotice(data.summary);
                setConversationMessages((prev) => [
                  ...prev,
                  {
                    id: `msg-u-${Date.now()}`,
                    role: 'user',
                    text: fallbackText,
                    timestamp: nowTime,
                    mode: activeMode,
                    isDemo: false,
                  },
                  {
                    id: `msg-a-${Date.now() + 1}`,
                    role: 'companion',
                    text: data.summary,
                    timestamp: nowTime,
                    mode: activeMode,
                    isDemo: false,
                  },
                ]);
                appendLog('SupabaseAgent', `agent-command status=${data.status}`, 'info');
                voice.speak(data.summary.slice(0, 220));
              })
              .finally(() => {
                setIntelligencePhase('idle');
              });
            return;
          }

          void runIntelligenceResearch({
            query: followup.resolvedPrompt,
            domain: clar.domain,
            answers: clar.completedAnswers,
            language: effectiveLang,
            easyMode: easyModeSettings.enabled,
          })
            .then((answer) => {
              setIntelligencePhase('preparing_answer');
              setIntelligenceAnswer(answer);
              setConversationMemory({
                lastTopic: answer.understood,
                lastDomain: clar.domain,
                lastRecommendations: answer.sources.slice(0, 3).map((s, idx) => ({
                  index: idx + 1,
                  title: s.label,
                  detail: s.url,
                  url: s.url,
                })),
                lastAnswerSummary: answer.simpleExplanation,
                preferredLanguage: effectiveLang,
              });
              setSmartWorkspace({
                category: 'study_assistant',
                title: answer.understood,
                note: answer.recommendedSolution,
                url: answer.sources[0]?.url,
              });
              setLastDemoNotice(answer.spokenSummary);
              setConversationMessages((prev) => [
                ...prev,
                {
                  id: `msg-u-${Date.now()}`,
                  role: 'user',
                  text: fallbackText,
                  timestamp: nowTime,
                  mode: activeMode,
                  isDemo: false,
                },
                {
                  id: `msg-a-${Date.now() + 1}`,
                  role: 'companion',
                  text: answer.simpleExplanation,
                  timestamp: nowTime,
                  mode: activeMode,
                  isDemo: false,
                },
              ]);
              setCompanionMoodState('idle');
              voice.speak(answer.spokenSummary);
            })
            .finally(() => {
              setIntelligencePhase('idle');
            });
        },
      });

      if (result.deduplicated) return;
    },
    [
      addStudyTask,
      appendLog,
      clearDemoTimers,
      commandInput,
      deleteStudyTask,
      enterLiveMode,
      mediaPlayer,
      openDailyAssistant,
      openScamGuard,
      openVisionWorkspace,
      pendingClarification,
      reminders,
      speechLocale,
      studentProfile.preferredLanguage,
      studyTasks,
      triggerDemoState,
      updateEasyModeSettings,
      voice,
    ]
  );

  // Persist local memory & preferences whenever state updates
  useEffect(() => {
    submitRef.current = submitDemoCommand;
  }, [submitDemoCommand]);

  const agentContext = useMemo<AgentContext>(
    () =>
      buildAgentContext({
        profile: studentProfile,
        personality: personalityConfig,
        mood: selectedMood,
        memories,
        memoryEnabled,
        recentMessages: conversationMessages,
      }),
    [
      studentProfile,
      personalityConfig,
      selectedMood,
      memories,
      memoryEnabled,
      conversationMessages,
    ]
  );

  const applyAccountState = useCallback((nextAccountId: string, fallbackName?: string) => {
    const persisted = loadPersistedState(nextAccountId);
    const autopilot = loadAutopilotData(nextAccountId);
    setStudyTasks(autopilot.tasks);
    setLibraryArtifacts(autopilot.artifacts);
    setStudentProfile({
      ...persisted.studentProfile,
      name: persisted.studentProfile.name || fallbackName || '',
      nickname:
        persisted.studentProfile.nickname ||
        fallbackName?.split(' ')[0] ||
        '',
    });
    setPersonalityModeState(persisted.personalityMode);
    setSelectedMoodState(persisted.selectedMood);
    setWorldPreset(persisted.worldPreset);
    setHomepageStyle(persisted.homepageStyle);
    setMovementMode(persisted.movementMode);
    setChameleonSettings(persisted.chameleonSettings);
    setEasyModeSettings(persisted.easyModeSettings);
    setSpeechLocale(persisted.speechLocale);
    setVoicePreferences(persisted.voicePreferences);
    setAutoListenOnOpen(persisted.autoListenOnOpen);
    setRoomEnvironment(persisted.roomEnvironment);
    setEffectsIntensity(persisted.effectsIntensity);
    setLowPerformanceMode(persisted.lowPerformanceMode);
    setMemoryEnabled(persisted.memoryEnabled);
    setMemories(persisted.memories);
    setCommandHistory(persisted.commandHistory);
    return persisted;
  }, []);

  const handleAuthenticatedSession = useCallback(
    (session: AuthSession) => {
      const persisted = applyAccountState(session.userId, session.fullName);
      setAuthSession(session);
      setActiveNav('command-center');
      setShowOnboarding(
        Boolean(session.isNewSignup || !persisted.studentProfile.onboardingCompleted)
      );
    },
    [applyAccountState]
  );

  const handleContinueAsGuest = useCallback(() => {
    const guest = enterGuestSession();
    const persisted = applyAccountState(guest.userId);
    setAuthSession(guest);
    setActiveNav('command-center');
    setShowOnboarding(!persisted.studentProfile.onboardingCompleted);
  }, [applyAccountState]);

  const completeOnboarding = useCallback(() => {
    setShowOnboarding(false);
  }, []);

  const logoutAccount = useCallback(async () => {
    voice.stopListening();
    voice.stopSpeaking();
    media.stopAllStreams();
    await logoutAuthSession();
    setShowOnboarding(false);
    setAuthSession(null);
    setActiveNav('command-center');
  }, [voice, media]);

  const clearAccountPersonalData = useCallback(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(getMemoryStorageKey(accountId));
      window.localStorage.removeItem(getAutopilotStorageKey(accountId));
    }
    const fresh = createDefaultPersistedState();
    savePersistedState(fresh, accountId);
    applyAccountState(accountId, authSession?.fullName);
  }, [accountId, applyAccountState, authSession?.fullName]);

  const clearIntelligenceAnswer = useCallback(() => {
    setIntelligenceAnswer(null);
  }, []);

  const refreshBackendMemories = useCallback(
    async (searchQuery?: string) => {
      if (authSession?.mode !== 'authenticated' || !isSupabaseConfigured()) return;
      const res = searchQuery?.trim()
        ? await companionMemory('search', { query: searchQuery.trim() })
        : await companionMemory('list');
      if (res.ok && Array.isArray(res.data.memories)) {
        setBackendMemories(res.data.memories);
      }
    },
    [authSession?.mode]
  );

  const createBackendMemory = useCallback(
    async (params: { category: string; key: string; value: string }) => {
      const res = await companionMemory('create', {
        category: params.category,
        key: params.key,
        value: params.value,
        overwrite: false,
      });
      if (!res.ok) return { ok: false, error: res.error };
      await refreshBackendMemories();
      return { ok: true };
    },
    [refreshBackendMemories]
  );

  const updateBackendMemory = useCallback(
    async (params: { memoryId: string; category: string; key: string; value: string }) => {
      const res = await companionMemory('update', params);
      if (!res.ok) return { ok: false, error: res.error };
      await refreshBackendMemories();
      return { ok: true };
    },
    [refreshBackendMemories]
  );

  const deleteBackendMemory = useCallback(
    async (memoryId: string) => {
      const res = await companionMemory('delete', { memoryId });
      if (!res.ok) return { ok: false, error: res.error };
      await refreshBackendMemories();
      return { ok: true };
    },
    [refreshBackendMemories]
  );

  const clearBackendMemories = useCallback(async () => {
    const res = await companionMemory('clear_all', { confirm: true });
    if (!res.ok) return { ok: false, error: res.error };
    setBackendMemories([]);
    return { ok: true };
  }, []);

  const refreshBackendRoutines = useCallback(async () => {
    if (authSession?.mode !== 'authenticated' || !isSupabaseConfigured()) return;
    const [tplRes, listRes] = await Promise.all([
      companionRoutines('templates'),
      companionRoutines('list'),
    ]);
    if (tplRes.ok && Array.isArray(tplRes.data.templates)) {
      setRoutineTemplates(tplRes.data.templates);
    }
    if (listRes.ok && Array.isArray(listRes.data.routines)) {
      setBackendRoutines(listRes.data.routines);
    }
  }, [authSession?.mode]);

  const executeBackendRoutine = useCallback(
    async (routineIdOrSlug: string) => {
      setCompanionMoodState('thinking');
      const res = await companionRoutines('execute', {
        routineId: routineIdOrSlug,
        slug: routineIdOrSlug,
      });
      if (!res.ok) {
        setCompanionMoodState('error');
        setLastDemoNotice(res.error);
        return { ok: false, error: res.error };
      }
      if (res.data.status === 'waiting_for_approval' && res.data.approvalId) {
        setPendingBackendApproval({
          approvalId: res.data.approvalId,
          taskId: routineIdOrSlug,
          summary: res.data.summary || 'Routine step requires your approval.',
          status: 'pending',
        });
        setCompanionMoodState('curious');
      } else {
        setCompanionMoodState('success');
      }
      const msg = res.data.summary || 'Routine executed.';
      setLastDemoNotice(msg);
      voice.speak(msg);
      return { ok: true, summary: msg };
    },
    [voice]
  );

  const cancelBackendRoutine = useCallback(async (routineId: string) => {
    const res = await companionRoutines('cancel', { routineId });
    if (!res.ok) return { ok: false, error: res.error };
    setLastDemoNotice('Routine cancelled.');
    return { ok: true };
  }, []);

  const toggleBackendRoutine = useCallback(
    async (routineId: string, enabled: boolean) => {
      await companionRoutines(enabled ? 'enable' : 'disable', { routineId });
      await refreshBackendRoutines();
    },
    [refreshBackendRoutines]
  );

  const createBackendRoutine = useCallback(
    async (params: {
      name: string;
      triggerPhrase: string;
      description?: string;
      steps: Array<Record<string, unknown>>;
    }) => {
      const res = await companionRoutines('create', {
        name: params.name,
        trigger_phrase: params.triggerPhrase,
        description: params.description,
        steps: params.steps,
      });
      if (!res.ok) return { ok: false, error: res.error };
      await refreshBackendRoutines();
      return { ok: true };
    },
    [refreshBackendRoutines]
  );

  const deleteBackendRoutine = useCallback(
    async (routineId: string) => {
      await companionRoutines('delete', { routineId });
      await refreshBackendRoutines();
    },
    [refreshBackendRoutines]
  );

  const syncWithBackend = useCallback(async () => {
    if (authSession?.mode !== 'authenticated' || !isSupabaseConfigured()) return;
    const res = await companionSync({
      updatedSince: lastSyncIsoRef.current,
      limit: 50,
    });
    if (res.ok) {
      lastSyncIsoRef.current = res.data.serverTime;
      if (Array.isArray(res.data.memories)) {
        setBackendMemories(res.data.memories);
      }
      if (Array.isArray(res.data.routines)) {
        setBackendRoutines(res.data.routines);
      }
    }
    const timeline = await fetchUserTimelineData();
    if (timeline && timeline.pendingApprovals.length > 0) {
      const row = timeline.pendingApprovals[0] as Record<string, unknown>;
      setPendingBackendApproval((curr) =>
        curr ?? {
          approvalId: String(row.id),
          taskId: String(row.task_id ?? ''),
          summary: `Pending approval: ${String(row.action_name ?? 'Action')}`,
          actionName: row.action_name ? String(row.action_name) : undefined,
          provider: row.provider ? String(row.provider) : undefined,
          riskLevel: typeof row.risk_level === 'number' ? row.risk_level : undefined,
          proposedPayload:
            row.proposed_payload && typeof row.proposed_payload === 'object'
              ? (row.proposed_payload as Record<string, unknown>)
              : undefined,
          status: row.status ? String(row.status) : 'pending',
          expiresAt: row.expires_at ? String(row.expires_at) : undefined,
        }
      );
    }
  }, [authSession?.mode]);

  useEffect(() => {
    if (authSession?.mode !== 'authenticated' || !isSupabaseConfigured()) return;
    const isElectron =
      typeof window !== 'undefined' && Boolean(window.agentxDesktop?.isElectron);
    if (!registeredDeviceId) {
      void companionDeviceRegister({
        deviceName: isElectron ? 'AgentX Windows Laptop' : 'AgentX Web Browser',
        platform: isElectron ? 'desktop_windows' : 'web',
        capabilities: isElectron
          ? [
              'open_application',
              'close_application',
              'open_website',
              'start_timer',
              'system_volume',
              'screen_ocr',
            ]
          : ['open_website', 'start_timer'],
      }).then((res) => {
        if (res.ok && res.data.device?.id) {
          setRegisteredDeviceId(res.data.device.id);
          try {
            localStorage.setItem('agentx_device_id', res.data.device.id);
          } catch {
            // ignore
          }
        }
      });
    }
    void syncWithBackend();
    void refreshBackendRoutines();
    const onFocus = () => {
      void syncWithBackend();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [authSession?.mode, refreshBackendRoutines, registeredDeviceId, syncWithBackend]);

  const emergencyStop = useCallback(async () => {
    voice.stopSpeaking();
    voice.disableHandsFreeSession();
    clearDemoTimers();
    setCompanionMoodState('idle');
    setLastDemoNotice('Emergency Stop activated. All local and active tasks stopped.');
    if (authSession?.mode === 'authenticated' && isSupabaseConfigured()) {
      await cancelAgentTask({ cancelAll: true });
      if (activeExecutionPlan?.id) {
        await companionPlanCancel(activeExecutionPlan.id);
        setActiveExecutionPlan(null);
      }
      await syncWithBackend();
    }
  }, [activeExecutionPlan?.id, authSession?.mode, clearDemoTimers, syncWithBackend, voice]);

  const resolveBackendApproval = useCallback(
    async (decision: 'approve' | 'reject', remember = false) => {
      if (!pendingBackendApproval) return;
      const target = pendingBackendApproval;
      setCompanionMoodState('thinking');
      const dec = await submitApprovalDecision({
        approvalId: target.approvalId,
        decision,
        remember: decision === 'approve' ? remember : false,
      });
      if (!dec.ok) {
        setCompanionMoodState('error');
        setLastDemoNotice(dec.error);
        return;
      }
      if (decision === 'reject') {
        setPendingBackendApproval(null);
        setCompanionMoodState('idle');
        setLastDemoNotice('Action rejected.');
        voice.speak('Okay, I cancelled that action.');
        await syncWithBackend();
        return;
      }
      const resumed = await resumeApprovedTask(target.approvalId);
      setPendingBackendApproval(null);
      if (!resumed.ok) {
        setCompanionMoodState('error');
        setLastDemoNotice(resumed.error);
        await syncWithBackend();
        return;
      }
      setCompanionMoodState('success');
      setLastDemoNotice(resumed.data.summary || 'Approved action executed.');
      voice.speak('Approved action completed.');
      await syncWithBackend();
    },
    [pendingBackendApproval, syncWithBackend, voice]
  );

  const value = useMemo<AgentXContextValue>(
    () => ({
      activeNav,
      setActiveNav,
      isLiveMode,
      enterLiveMode,
      exitLiveMode,
      isStudioFullscreen,
      enterStudioFullscreen,
      exitStudioFullscreen,
      personalityMode,
      setPersonalityMode,
      personalityConfig,
      theme,
      companionMood,
      setCompanionMood,
      selectedMood,
      setSelectedMood,
      smartGreeting,
      studentProfile,
      updateStudentProfile,
      memoryEnabled,
      setMemoryEnabled,
      memories,
      addMemory,
      updateMemory,
      deleteMemory,
      clearAllMemories,
      agentContext,
      isWakingUp,
      isSwitchingPersonality,
      isSidebarCollapsed,
      toggleSidebar,
      isMobileNavOpen,
      setMobileNavOpen,
      isMobileActivityOpen,
      setMobileActivityOpen,
      currentObjective,
      timelineSteps,
      connectedTools,
      activityLogs,
      commandHistory,
      conversationMessages,
      commandInput,
      setCommandInput,
      submitDemoCommand,
      triggerDemoState,
      lastDemoNotice,
      voice,
      autoListenOnOpen,
      setAutoListenOnOpen,
      activateAgentXSession,
      media,
      mediaPlayer,
      missionController,
      studyTasks,
      addStudyTask,
      addMultipleStudyTasks,
      updateStudyTask,
      deleteStudyTask,
      reorderStudyTask,
      clearDemoStudyTasks,
      libraryArtifacts,
      deleteLibraryArtifact,
      reminders,
      isPlanMyDayOpen,
      setPlanMyDayOpen,
      smartWorkspace,
      dismissSmartWorkspace,
      worldPreset,
      setWorldPreset,
      homepageStyle,
      setHomepageStyle,
      movementMode,
      setMovementMode,
      cuteQuirk,
      setCuteQuirk,
      chameleonSettings,
      updateChameleonSettings,
      easyModeSettings,
      updateEasyModeSettings,
      speechLocale,
      setSpeechLocale,
      voicePreferences,
      updateVoicePreferences,
      pendingLaunchResult,
      dismissPendingLaunch,
      pendingReminderDraft,
      confirmPendingReminder,
      cancelPendingReminder,
      scamGuardOpen,
      setScamGuardOpen,
      openScamGuard,
      visionOpen,
      setVisionOpen,
      visionHintAction,
      openVisionWorkspace,
      dailyAssistantOpen,
      setDailyAssistantOpen,
      openDailyAssistant,
      mediLensOpen,
      setMediLensOpen,
      mediLensHintAction,
      openMediLens,
      backendOnline,
      handsFreeStatus,
      startPythonHandsFree,
      pausePythonHandsFree,
      stopPythonHandsFree,
      stopPythonSpeaking,
      roomEnvironment,
      setRoomEnvironment,
      effectsIntensity,
      setEffectsIntensity,
      lowPerformanceMode,
      setLowPerformanceMode,
      isTabHidden,
      pendingMissionObjective,
      launchMissionInWorkspace,
      clearPendingMissionObjective,
      authSession,
      showOnboarding,
      handleAuthenticatedSession,
      handleContinueAsGuest,
      completeOnboarding,
      logoutAccount,
      clearAccountPersonalData,
      intelligencePhase,
      intelligenceAnswer,
      clearIntelligenceAnswer,
      pendingBackendApproval,
      resolveBackendApproval,
      emergencyStop,
      registeredDeviceId,
      backendMemories,
      refreshBackendMemories,
      createBackendMemory,
      updateBackendMemory,
      deleteBackendMemory,
      clearBackendMemories,
      backendRoutines,
      routineTemplates,
      refreshBackendRoutines,
      executeBackendRoutine,
      cancelBackendRoutine,
      toggleBackendRoutine,
      createBackendRoutine,
      deleteBackendRoutine,
      activeExecutionPlan,
      setActiveExecutionPlan,
      syncWithBackend,
      commandDiagnostic,
    }),
    [
      activeNav,
      isLiveMode,
      enterLiveMode,
      exitLiveMode,
      isStudioFullscreen,
      enterStudioFullscreen,
      exitStudioFullscreen,
      personalityMode,
      setPersonalityMode,
      personalityConfig,
      theme,
      companionMood,
      setCompanionMood,
      selectedMood,
      setSelectedMood,
      smartGreeting,
      studentProfile,
      updateStudentProfile,
      memoryEnabled,
      memories,
      addMemory,
      updateMemory,
      deleteMemory,
      clearAllMemories,
      agentContext,
      isWakingUp,
      isSwitchingPersonality,
      isSidebarCollapsed,
      toggleSidebar,
      isMobileNavOpen,
      setMobileNavOpen,
      isMobileActivityOpen,
      setMobileActivityOpen,
      currentObjective,
      timelineSteps,
      connectedTools,
      activityLogs,
      commandHistory,
      conversationMessages,
      commandInput,
      submitDemoCommand,
      triggerDemoState,
      lastDemoNotice,
      voice,
      autoListenOnOpen,
      activateAgentXSession,
      media,
      mediaPlayer,
      missionController,
      studyTasks,
      addStudyTask,
      addMultipleStudyTasks,
      updateStudyTask,
      deleteStudyTask,
      reorderStudyTask,
      clearDemoStudyTasks,
      libraryArtifacts,
      deleteLibraryArtifact,
      reminders,
      isPlanMyDayOpen,
      setPlanMyDayOpen,
      smartWorkspace,
      dismissSmartWorkspace,
      worldPreset,
      homepageStyle,
      movementMode,
      cuteQuirk,
      chameleonSettings,
      updateChameleonSettings,
      easyModeSettings,
      updateEasyModeSettings,
      speechLocale,
      voicePreferences,
      updateVoicePreferences,
      pendingLaunchResult,
      pendingReminderDraft,
      confirmPendingReminder,
      cancelPendingReminder,
      dismissPendingLaunch,
      scamGuardOpen,
      openScamGuard,
      visionOpen,
      visionHintAction,
      openVisionWorkspace,
      dailyAssistantOpen,
      openDailyAssistant,
      mediLensOpen,
      mediLensHintAction,
      openMediLens,
      backendOnline,
      handsFreeStatus,
      startPythonHandsFree,
      pausePythonHandsFree,
      stopPythonHandsFree,
      stopPythonSpeaking,
      roomEnvironment,
      effectsIntensity,
      lowPerformanceMode,
      isTabHidden,
      pendingMissionObjective,
      launchMissionInWorkspace,
      clearPendingMissionObjective,
      authSession,
      showOnboarding,
      handleAuthenticatedSession,
      handleContinueAsGuest,
      completeOnboarding,
      logoutAccount,
      clearAccountPersonalData,
      intelligencePhase,
      intelligenceAnswer,
      clearIntelligenceAnswer,
      pendingBackendApproval,
      resolveBackendApproval,
      emergencyStop,
      registeredDeviceId,
      backendMemories,
      refreshBackendMemories,
      createBackendMemory,
      updateBackendMemory,
      deleteBackendMemory,
      clearBackendMemories,
      backendRoutines,
      routineTemplates,
      refreshBackendRoutines,
      executeBackendRoutine,
      cancelBackendRoutine,
      toggleBackendRoutine,
      createBackendRoutine,
      deleteBackendRoutine,
      activeExecutionPlan,
      syncWithBackend,
      commandDiagnostic,
    ]
  );

  return <AgentXContext.Provider value={value}>{children}</AgentXContext.Provider>;
};

export function useAgentX(): AgentXContextValue {
  const ctx = useContext(AgentXContext);
  if (!ctx) {
    throw new Error('useAgentX must be used within an AgentXProvider');
  }
  return ctx;
}
