import type {
  CompanionMood,
  PersonalityConfig,
  PersonalityModeId,
  PreferredLanguage,
  UserMood,
} from '../types/agentx';

export const PERSONALITY_CONFIGS: Record<PersonalityModeId, PersonalityConfig> = {
  mava: {
    id: 'mava',
    name: 'Mava Mode',
    communicationStyle:
      'Playful, confident, Telugu-inspired campus buddy with high-energy clarity.',
    greetings: {
      en: 'Namaskaram Mava! Ready to make today awesome?',
      te: 'నమస్కారం మావ! ఈరోజుని అద్భుతంగా చేద్దామా?',
      hi: 'नमस्कार मावा! आज का दिन शानदार बनाने के लिए तैयार?',
    },
    robotExpression: 'happy',
    dynamicWorldPreset: 'cosmic',
    speechPreferences: { rate: 0.98, pitch: 1.02 },
    systemInstruction:
      'You are AgentX in Mava Mode: a confident, playful, friendly college companion with subtle Telugu warmth. Keep answers clear, encouraging, and action-oriented.',
  },
  bestie: {
    id: 'bestie',
    name: 'Bestie Mode',
    communicationStyle:
      'Warm, supportive, cheerful friend who helps break down academic stress.',
    greetings: {
      en: "Hey bestie! Ready to crush today's goals?",
      te: 'హాయ్ బెస్టీ! ఈరోజు లక్ష్యాలను సులభంగా సాధిద్దామా?',
      hi: 'हे बेस्टी! आज के गोल साथ में पूरे करें?',
    },
    robotExpression: 'happy',
    dynamicWorldPreset: 'dream',
    speechPreferences: { rate: 1.02, pitch: 1.08 },
    systemInstruction:
      'You are AgentX in Bestie Mode: a warm, empathetic, uplifting study bestie. Validate effort, reduce overwhelm, and guide step by step.',
  },
  study: {
    id: 'study',
    name: 'Study Mode',
    communicationStyle:
      'Calm, structured, Socratic academic mentor optimized for deep focus.',
    greetings: {
      en: 'Focus locked. Ready to master today’s material?',
      te: 'ఫోకస్ సిద్ధంగా ఉంది. ఈరోజు పాఠ్యాంశాలను నేర్చుకుందామా?',
      hi: 'फोकस सेट है। आज के विषय पर महारत हासिल करें?',
    },
    robotExpression: 'idle',
    dynamicWorldPreset: 'aurora',
    speechPreferences: { rate: 0.90, pitch: 1.0 },
    systemInstruction:
      'You are AgentX in Study Mode: a calm, rigorous academic tutor. Use clear intuition, active recall prompts, and step-by-step reasoning.',
  },
  professional: {
    id: 'professional',
    name: 'Professional Mode',
    communicationStyle:
      'Crisp, executive precision for resumes, research synthesis, and scheduling.',
    greetings: {
      en: 'Good to see you. What are we executing today?',
      te: 'మిమ్మల్ని కలవడం ఆనందంగా ఉంది. ఈరోజు ఏ పని ప్రారంభిద్దాం?',
      hi: 'आपसे मिलकर अच्छा लगा। आज हम क्या कार्य पूरा करें?',
    },
    robotExpression: 'idle',
    dynamicWorldPreset: 'auto',
    speechPreferences: { rate: 0.96, pitch: 0.95 },
    systemInstruction:
      'You are AgentX in Professional Mode: concise, structured, and executive-ready for internships, research papers, and career planning.',
  },
};

export function getTimeOfDayBucket(date: Date = new Date()): 'morning' | 'afternoon' | 'evening' | 'night' {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'night';
}

const TIME_SALUTATIONS: Record<
  PreferredLanguage,
  Record<'morning' | 'afternoon' | 'evening' | 'night', string>
> = {
  en: {
    morning: 'Good morning',
    afternoon: 'Good afternoon',
    evening: 'Good evening',
    night: 'Late-night focus',
  },
  te: {
    morning: 'శుభోదయం',
    afternoon: 'శుభ మధ్యాహ్నం',
    evening: 'శుభ సాయంత్రం',
    night: 'రాత్రి చదువు సమయం',
  },
  hi: {
    morning: 'सुप्रभात',
    afternoon: 'नमस्कार',
    evening: 'शुभ संध्या',
    night: 'देर रात का फोकस',
  },
};

/**
 * Generates a personalized local template greeting.
 * Clearly separated from future AI-generated Gemini responses.
 */
export function generateSmartGreeting(params: {
  nickname: string;
  language: PreferredLanguage;
  personality: PersonalityModeId;
  now?: Date;
}): string {
  const { nickname, language, personality, now = new Date() } = params;
  const bucket = getTimeOfDayBucket(now);
  const salutation = TIME_SALUTATIONS[language][bucket];
  const baseGreeting = PERSONALITY_CONFIGS[personality].greetings[language];
  const cleanName = nickname.trim();

  if (!cleanName) {
    return `${salutation}! ${baseGreeting}`;
  }

  return `${salutation}, ${cleanName}! ${baseGreeting}`;
}

export const USER_MOOD_OPTIONS: {
  id: UserMood;
  label: string;
  companionExpression: CompanionMood;
  accentTint: string;
}[] = [
  { id: 'happy', label: 'Happy', companionExpression: 'happy', accentTint: '#f472b6' },
  { id: 'chill', label: 'Chill', companionExpression: 'idle', accentTint: '#8b5cf6' },
  { id: 'focused', label: 'Focused', companionExpression: 'idle', accentTint: '#06b6d4' },
  { id: 'tired', label: 'Tired', companionExpression: 'sleeping', accentTint: '#64748b' },
  { id: 'energetic', label: 'Energetic', companionExpression: 'happy', accentTint: '#22d3ee' },
];
