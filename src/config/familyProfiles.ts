import type { UserType } from '../types/agentx';

export type FamilyProfileId =
  | 'student'
  | 'parent'
  | 'senior'
  | 'professional'
  | 'general';

export interface FamilyProfileConfig {
  id: FamilyProfileId;
  label: string;
  tagline: string;
  highlights: string[];
  trySaying: string[];
  easyModeRecommended: boolean;
  slowerSpeechRecommended: boolean;
  recommendedVoiceRate?: number;
}

export const FAMILY_PROFILE_LIST: FamilyProfileConfig[] = [
  {
    id: 'student',
    label: 'Student Mode',
    tagline: 'Study Planner, Autopilot, Exam Prep & Research',
    highlights: [
      'Study Planner',
      'Student Autopilot',
      'Exam preparation',
      'Research assistance',
      'Assignment reminders',
      'AgentX Vision',
    ],
    trySaying: [
      'Help me prepare for my exam.',
      'Hey Mama, plan my day.',
      'Read this document aloud.',
    ],
    easyModeRecommended: false,
    slowerSpeechRecommended: false,
  },
  {
    id: 'parent',
    label: 'Parent Mode',
    tagline: 'Daily Assistant, Household, Scam Guard & MediLens',
    highlights: [
      'Daily Assistant',
      'Household reminders',
      'Scam Guard',
      'Medicine Lens',
      'Family planning',
    ],
    trySaying: [
      'Remind me tomorrow at 9 AM.',
      'Check this message for scams.',
      'Scan this medicine.',
    ],
    easyModeRecommended: false,
    slowerSpeechRecommended: false,
  },
  {
    id: 'senior',
    label: 'Senior Mode',
    tagline: 'Large readable text, 48px+ targets, slow speech & safety',
    highlights: [
      'Larger readable text',
      'Minimum 48px touch targets',
      'Slower adjustable speech',
      'Medicine reminders',
      'Scam Guard',
      'Read Aloud & Repeat',
    ],
    trySaying: [
      'Scan this medicine.',
      'Check this message for scams.',
      'Remind me tomorrow at 9 AM.',
    ],
    easyModeRecommended: true,
    slowerSpeechRecommended: true,
    recommendedVoiceRate: 0.84,
  },
  {
    id: 'professional',
    label: 'Professional Mode',
    tagline: 'Daily briefing, meetings, Agent Workspace & Research',
    highlights: [
      'Daily briefing',
      'Meeting reminders',
      'Agent Workspace',
      'Research assistance',
      'Productivity planning',
    ],
    trySaying: [
      'Hey Mama, plan my day.',
      'Remind me tomorrow at 9 AM.',
      'Read this document aloud.',
    ],
    easyModeRecommended: false,
    slowerSpeechRecommended: false,
  },
  {
    id: 'general',
    label: 'General Mode',
    tagline: 'Balanced access to all AgentX features',
    highlights: [
      'Balanced quick actions',
      'Voice & text companion',
      'All tools accessible',
    ],
    trySaying: [
      'Hey Mama, plan my day.',
      'Check this message for scams.',
      'Scan this medicine.',
    ],
    easyModeRecommended: false,
    slowerSpeechRecommended: false,
  },
];

export function userTypeToFamilyProfile(userType?: UserType): FamilyProfileId {
  if (userType === 'student') return 'student';
  if (userType === 'parent') return 'parent';
  if (userType === 'senior') return 'senior';
  if (userType === 'professional' || userType === 'entrepreneur') return 'professional';
  return 'general';
}

export function familyProfileToUserType(profile: FamilyProfileId): UserType {
  if (profile === 'general') return 'other';
  return profile;
}

export function getTimeAwarePersonalizedGreeting(params: {
  displayName?: string;
  isGuest: boolean;
  pendingTaskCount: number;
  now?: Date;
}): { headline: string; subline: string } {
  const { displayName, isGuest, pendingTaskCount, now = new Date() } = params;
  const hour = now.getHours();
  const timeSalutation =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const cleanName = displayName?.trim();
  const headline =
    !isGuest && cleanName && cleanName.toLowerCase() !== 'guest'
      ? `${timeSalutation}, ${cleanName}. Ready for today?`
      : 'Welcome back! What are we working on?';

  const subline =
    pendingTaskCount > 0
      ? `You have ${pendingTaskCount} ${pendingTaskCount === 1 ? 'task' : 'tasks'} remaining today.`
      : 'No pending tasks scheduled yet — ask me anything to get started.';

  return { headline, subline };
}
