import type { PreferredLanguage } from '../types/agentx';
import type { SpeechLocale } from '../types/commands';

export interface WakePhraseMatch {
  matched: boolean;
  isStandalone: boolean;
  remainder: string;
}

const lastPickedByCategory = new Map<string, string>();

export function pickNonRepeating(category: string, options: string[]): string {
  if (options.length === 0) return '';
  if (options.length === 1) return options[0];
  const prev = lastPickedByCategory.get(category);
  const candidates = options.filter((o) => o !== prev);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)] ?? options[0];
  lastPickedByCategory.set(category, chosen);
  return chosen;
}

export function getWakeResponseByLanguage(
  language: PreferredLanguage,
  locale?: SpeechLocale
): string {
  if (language === 'te' || locale === 'te-IN') {
    return pickNonRepeating('wake-te', [
      'చెప్పు మావా, ఏం కావాలి?',
      'అవును మావా, వింటున్నాను. చెప్పు.',
      'హాయ్ మావా! ఏం సహాయం కావాలి?',
    ]);
  }
  if (language === 'hi' || locale === 'hi-IN') {
    return pickNonRepeating('wake-hi', [
      'Haan bhai, batao kya karna hai?',
      'Bilkul, main sun raha hoon. Bolo!',
      'Haan dost, kya madad karoon?',
    ]);
  }
  return pickNonRepeating('wake-en', [
    'Yes Mava, tell me.',
    "Hey bro, I'm listening.",
    'Of course! What do you need?',
    'Hey! Ready when you are.',
  ]);
}

export function pickAppLaunchReply(label: string): string {
  const templates = [
    `Opening ${label} for you.`,
    `Sure, launching ${label}.`,
    `Got it — opening ${label}.`,
  ];
  return pickNonRepeating(`launch-${label}`, templates);
}

export function pickTaskCompletedReply(title?: string): string {
  if (title) {
    return pickNonRepeating('task-done', [
      `All done! "${title}" is marked complete.`,
      `Nice work — "${title}" is finished.`,
      `Completed "${title}". What's next?`,
    ]);
  }
  return pickNonRepeating('task-done-generic', [
    'All done!',
    'Completed! Let me know what is next.',
    'Got that taken care of.',
  ]);
}

const WAKE_PATTERNS: RegExp[] = [
  /^(?:hey|hello|hi)[,\s]+(?:agent\s*x|agent\s*ex|agent-x|agentx|agentix)\b[,:\s-]*(.*)$/i,
  /^(?:hey|hello|hi)[,\s]+(?:mama|mamma|maava|mava|bro|buddy)\b[,:\s-]*(.*)$/i,
];

export function matchWakePhrase(transcript: string): WakePhraseMatch {
  const cleaned = transcript
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^[,.!?\s-]+/, '')
    .replace(/[.!?।]+$/g, '')
    .trim();

  for (const rx of WAKE_PATTERNS) {
    const m = cleaned.match(rx);
    if (m) {
      const remainder = (m[1] ?? '').replace(/^[,.!?\s-]+/, '').trim();
      return {
        matched: true,
        isStandalone: remainder.length === 0,
        remainder,
      };
    }
  }
  return { matched: false, isStandalone: false, remainder: cleaned };
}
