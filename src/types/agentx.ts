export type PersonalityModeId = 'mava' | 'bestie' | 'study' | 'professional';

export type NavSectionId =
  | 'command-center'
  | 'daily-assistant'
  | 'student-autopilot'
  | 'agent-workspace'
  | 'vision'
  | 'medi-lens'
  | 'scam-guard'
  | 'task-history'
  | 'memory'
  | 'settings';

export type CompanionMood =
  | 'idle'
  | 'happy'
  | 'curious'
  | 'excited'
  | 'focused'
  | 'celebrating'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'executing'
  | 'success'
  | 'confused'
  | 'error'
  | 'sleeping';

export type PersonalityMotionStyle = 'energetic' | 'bouncy' | 'calm' | 'controlled';

export interface PersonalityMotionProfile {
  style: PersonalityMotionStyle;
  floatDistance: number;
  floatDuration: number;
  bounceScale: number;
  ringSpeedMultiplier: number;
  expressionTone: string;
}

export type TaskStepStatus = 'completed' | 'in_progress' | 'queued';

export interface PersonalityTheme {
  id: PersonalityModeId;
  name: string;
  shortLabel: string;
  colorName: string;
  description: string;
  greeting: string;
  subGreeting: string;
  statusLabel: string;
  accentHex: string;
  accentRgb: string;
  secondaryHex: string;
  secondaryRgb: string;
  glowRgba: string;
  glowSoftRgba: string;
  borderRgba: string;
  gradientClass: string;
  badgeClass: string;
  motionProfile: PersonalityMotionProfile;
}

export interface NavItem {
  id: NavSectionId;
  label: string;
  description: string;
}

export interface QuickAction {
  id: string;
  label: string;
  prompt: string;
  category: 'study' | 'research' | 'plan' | 'solve';
}

export interface TaskTimelineStep {
  id: string;
  title: string;
  detail: string;
  timestamp: string;
  status: TaskStepStatus;
}

export interface ConnectedTool {
  id: string;
  name: string;
  category: string;
  status: 'connected' | 'standby';
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  source: string;
  message: string;
  level: 'info' | 'demo' | 'system';
}

export interface CommandHistoryItem {
  id: string;
  command: string;
  mode: PersonalityModeId;
  timestamp: string;
  note: string;
}

export interface ConversationMessage {
  id: string;
  role: 'user' | 'companion';
  text: string;
  timestamp: string;
  mode: PersonalityModeId;
  isDemo: boolean;
}

export type LiveWorldPreset = 'auto' | 'cosmic' | 'aurora' | 'dream' | 'minimal';

export type HomepageStyle = 'virtual-world' | 'classic';

export type MovementMode = 'follow-me' | 'calm' | 'playful' | 'free-roam';

export type CuteQuirk = 'none' | 'wave' | 'spin' | 'dance';

export type ChameleonColorMode = 'auto' | 'fixed' | 'rainbow';

export interface ChameleonSettings {
  enabled: boolean;
  colorMode: ChameleonColorMode;
  fixedColorHex: string;
  glowIntensity: number;
  trailsEnabled: boolean;
}

export type RoomEnvironmentPreset =
  | 'auto'
  | 'sunny-morning'
  | 'golden-sunset'
  | 'rainy-evening'
  | 'cozy-midnight';

export type PreferredLanguage = 'en' | 'te' | 'hi';

export type UserMood = 'happy' | 'chill' | 'focused' | 'tired' | 'energetic';

export type MemoryCategory = 'academic' | 'goal' | 'preference' | 'note';

export type UserType =
  | 'student'
  | 'professional'
  | 'parent'
  | 'senior'
  | 'entrepreneur'
  | 'other';

export interface StudentProfile {
  name: string;
  nickname: string;
  userType?: UserType;
  onboardingCompleted?: boolean;
  college: string;
  course: string;
  academicYear: string;
  subjects: string[];
  academicGoals: string;
  preferredLanguage: PreferredLanguage;
  defaultPersonality: PersonalityModeId;
  voiceRate: number;
  voicePitch: number;
}

export interface PersonalityConfig {
  id: PersonalityModeId;
  name: string;
  communicationStyle: string;
  greetings: Record<PreferredLanguage, string>;
  robotExpression: CompanionMood;
  dynamicWorldPreset: LiveWorldPreset;
  speechPreferences: {
    rate: number;
    pitch: number;
  };
  systemInstruction: string;
}

export interface MemoryEntry {
  id: string;
  title: string;
  content: string;
  category: MemoryCategory;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AgentTask {
  id: string;
  title: string;
  status: TaskStepStatus;
  mode: PersonalityModeId;
  timestamp: string;
  isDemo: boolean;
}

export interface AgentContext {
  profile: StudentProfile;
  personality: PersonalityConfig;
  mood: UserMood;
  activeMemories: MemoryEntry[];
  recentMessages: ConversationMessage[];
}
