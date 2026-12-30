/**
 * Phase 1: Intelligent natural-language intent understanding engine.
 *
 * Handles greeting/wake-word prefix normalization (including configurable
 * assistant names), English, Telugu, Hindi, mixed Telugu-English/Hindi-English,
 * common STT/spelling errors, multi-step commands, and ambiguous requests.
 *
 * Always produces a structured IntentResult without fabricating execution.
 */

export type IntentKind =
  | 'open_website'
  | 'open_application'
  | 'search_video'
  | 'search_web'
  | 'multi_step'
  | 'memory_command'
  | 'routine_trigger'
  | 'calendar_read'
  | 'calendar_write'
  | 'email_read'
  | 'email_write'
  | 'drive_read'
  | 'tasks_read'
  | 'reminders_read'
  | 'preference_update'
  | 'context_assist'
  | 'follow_up'
  | 'general_chat'
  | 'clarification_needed';

export type ExecutionLocation = 'backend' | 'device_companion' | 'browser' | 'hybrid';

export interface ProposedStep {
  id: number;
  action: string;
  description: string;
  handler: 'backend' | 'youtube-search' | 'companion.research' | 'device';
  parameters: Record<string, unknown>;
  afterSuccessOf: number | null;
  requiresApproval: boolean;
}

export interface IntentResult {
  intent: IntentKind;
  normalizedCommand: string;
  originalCommand: string;
  target: string | null;
  parameters: Record<string, unknown>;
  confidence: number;
  requiresClarification: boolean;
  clarificationQuestion: string | null;
  executionLocation: ExecutionLocation;
  requiresApproval: boolean;
  proposedSteps: ProposedStep[];
  correlationId: string;
  detectedLanguage: 'en' | 'te' | 'hi' | 'mixed';
}

export interface StripPrefixOptions {
  assistantNames?: string[];
  aliases?: string[];
}

const DEFAULT_WAKE_NAMES = [
  'agentx',
  'agent x',
  'mama',
  'mava',
  'bro',
  'buddy',
  'jarvis',
  'assistant',
  'anna',
  'dost',
  'yaar',
  'bhaiya',
];

const KNOWN_SITES: Record<string, { displayName: string; url: string }> = {
  youtube: { displayName: 'YouTube', url: 'https://www.youtube.com/' },
  gmail: { displayName: 'Gmail', url: 'https://mail.google.com/' },
  'google mail': { displayName: 'Gmail', url: 'https://mail.google.com/' },
  'google drive': { displayName: 'Google Drive', url: 'https://drive.google.com/' },
  drive: { displayName: 'Google Drive', url: 'https://drive.google.com/' },
  'google calendar': { displayName: 'Google Calendar', url: 'https://calendar.google.com/' },
  calendar: { displayName: 'Google Calendar', url: 'https://calendar.google.com/' },
  github: { displayName: 'GitHub', url: 'https://github.com/' },
  supabase: { displayName: 'Supabase', url: 'https://supabase.com/' },
  python: { displayName: 'Python', url: 'https://www.python.org/' },
  mdn: { displayName: 'MDN', url: 'https://developer.mozilla.org/' },
  google: { displayName: 'Google', url: 'https://www.google.com/' },
  linkedin: { displayName: 'LinkedIn', url: 'https://www.linkedin.com/' },
  notion: { displayName: 'Notion', url: 'https://www.notion.so/' },
  chatgpt: { displayName: 'ChatGPT', url: 'https://chatgpt.com/' },
  whatsapp: { displayName: 'WhatsApp', url: 'https://web.whatsapp.com/' },
  'whatsapp web': { displayName: 'WhatsApp', url: 'https://web.whatsapp.com/' },
  'vs code': { displayName: 'VS Code', url: 'https://code.visualstudio.com/' },
  vscode: { displayName: 'VS Code', url: 'https://code.visualstudio.com/' },
};

const STT_CORRECTIONS: ReadonlyArray<[RegExp, string]> = [
  [/\byoutub\b|\bu\s*tube\b|\byoutbe\b|\byoutube\.com\b/gi, 'youtube'],
  [/\bgmal\b|\bg\s*mail\b|\bgee\s*mail\b/gi, 'gmail'],
  [/\bcalender\b|\bcalandar\b|\bcalander\b/gi, 'calendar'],
  [/\bdriv\b|\bgdrive\b/gi, 'drive'],
  [/\bgithb\b|\bgit\s*hub\b/gi, 'github'],
  [/\bvs\s*cod\b/gi, 'vs code'],
  [/\bwatsapp\b|\bwhatsap\b|\bwhats\s*app\b/gi, 'whatsapp'],
  [/\bpythn\b|\bpithon\b/gi, 'python'],
  [/\btutrials?\b|\btutorals?\b/gi, 'tutorials'],
  [/\bsummaris\b|\bsumerize\b/gi, 'summarize'],
  [/\bremembr\b/gi, 'remember'],
  [/\bschdule\b|\bshedule\b/gi, 'schedule'],
  [/\bofcl\b|\boficial\b/gi, 'official'],
];

const ROUTINE_NAMES = [
  'start study mode',
  'start my day',
  'start work mode',
  'focus mode',
  'take a break',
  'exam preparation mode',
  'coding mode',
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function detectLanguageHint(text: string): 'en' | 'te' | 'hi' | 'mixed' {
  const hasTeluguScript = /[\u0C00-\u0C7F]/.test(text);
  const hasDevanagariScript = /[\u0900-\u097F]/.test(text);
  const hasLatin = /[a-zA-Z]/.test(text);

  if (hasTeluguScript && hasLatin) return 'mixed';
  if (hasDevanagariScript && hasLatin) return 'mixed';
  if (hasTeluguScript) return 'te';
  if (hasDevanagariScript) return 'hi';

  const lower = text.toLowerCase();
  const teRoman = /\b(naaku|naku|cheppu|chupinchu|teruvu|open chey|telugu|repu|eeroju|eroju|mama|mava|oka|kuda|gurthu)\b/.test(
    lower,
  );
  const hiRoman = /\b(kal|aaj|dikhao|batao|kholo|mujhe|mera|meri|kya|hai|bhai|yaar|dost|hindi|samjhao|yaad)\b/.test(
    lower,
  );

  if ((teRoman || hiRoman) && hasLatin) return 'mixed';
  return 'en';
}

/**
 * Strips leading greeting / wake-word prefixes ONLY from the start of a command.
 * Never alters quoted search queries or interior words.
 */
export function normalizeCommandPrefix(
  rawCommand: string,
  options: StripPrefixOptions = {},
): string {
  const original = rawCommand.trim();
  if (!original) return '';

  const names = Array.from(
    new Set(
      [...DEFAULT_WAKE_NAMES, ...(options.assistantNames ?? []), ...(options.aliases ?? [])]
        .map((n) => n.trim().toLowerCase())
        .filter((n) => n.length >= 2 && n.length <= 32),
    ),
  ).sort((a, b) => b.length - a.length);

  const nameGroup = names.map(escapeRegex).join('|');
  const prefixRe = new RegExp(
    `^(?:(?:hi|hey|hello|ok|okay|yo|namaste|namaskaram|please|pls)[\\s,]+)?(?:${nameGroup})(?:[\\s,:!\\-]+)+`,
    'i',
  );

  let cleaned = original;
  // Strip at most 2 chained leading prefixes (e.g., "Hey AgentX, Bro, open YouTube")
  for (let i = 0; i < 2; i++) {
    const next = cleaned.replace(prefixRe, '').trim();
    if (next === cleaned || !next) break;
    cleaned = next;
  }

  // Strip standalone polite greeting opener if followed by an action verb
  cleaned = cleaned
    .replace(/^(?:please|pls|kindly|can you|could you|would you)\s+/i, '')
    .replace(/[.!]+$/, '')
    .trim();

  // Apply safe STT spelling normalization only outside quoted text
  if (!/["“].+["”]/.test(cleaned)) {
    for (const [re, replacement] of STT_CORRECTIONS) {
      cleaned = cleaned.replace(re, replacement);
    }
  }

  return cleaned.trim() || original;
}

function buildResult(
  originalCommand: string,
  normalizedCommand: string,
  correlationId: string,
  partial: Omit<IntentResult, 'originalCommand' | 'normalizedCommand' | 'correlationId' | 'detectedLanguage'>,
): IntentResult {
  return {
    originalCommand,
    normalizedCommand,
    correlationId,
    detectedLanguage: detectLanguageHint(originalCommand),
    ...partial,
  };
}

export function understandIntent(
  rawCommand: string,
  options: {
    correlationId?: string;
    assistantNames?: string[];
    aliases?: string[];
    customRoutines?: string[];
    hasConversationContext?: boolean;
  } = {},
): IntentResult {
  const correlationId = options.correlationId ?? crypto.randomUUID();
  const original = rawCommand.trim();
  if (!original) {
    return buildResult(original, '', correlationId, {
      intent: 'clarification_needed',
      target: null,
      parameters: {},
      confidence: 0,
      requiresClarification: true,
      clarificationQuestion: 'What would you like me to help you with?',
      executionLocation: 'backend',
      requiresApproval: false,
      proposedSteps: [],
    });
  }

  const normalized = normalizeCommandPrefix(original, {
    assistantNames: options.assistantNames,
    aliases: options.aliases,
  });
  const lower = normalized.toLowerCase();

  // 1. Custom or default routine triggers
  const customNames = (options.customRoutines ?? []).map((r) => r.trim().toLowerCase()).filter(Boolean);
  const matchedRoutine = [...customNames, ...ROUTINE_NAMES].find((r) => lower === r || lower === `run ${r}`);
  if (matchedRoutine) {
    return buildResult(original, normalized, correlationId, {
      intent: 'routine_trigger',
      target: matchedRoutine,
      parameters: { routineName: matchedRoutine },
      confidence: 0.96,
      requiresClarification: false,
      clarificationQuestion: null,
      executionLocation: 'hybrid',
      requiresApproval: false,
      proposedSteps: [
        {
          id: 1,
          action: 'routine.execute',
          description: `Preview and run routine "${matchedRoutine}"`,
          handler: 'backend',
          parameters: { routineName: matchedRoutine },
          afterSuccessOf: null,
          requiresApproval: false,
        },
      ],
    });
  }

  // 2. Multi-step: "Open YouTube and play/search the first <query> [video/tutorial]"
  // Preserves meaningful terms such as "tutorial", "course", "lecture", "song".
  const ytPlayFirst = normalized.match(
    /^(?:open\s+youtube[, ]+(?:and\s+)?)?(?:search\s+(?:for\s+)?(.+?)(?:\s+on\s+youtube)?\s+and\s+(?:play|open)\s+(?:the\s+)?first(?:\s+(?:video|result|tutorial))?|play\s+(?:the\s+)?first\s+(.+?)(?:\s+(?:video|result))?(?:\s+on\s+youtube)?)$/i,
  );
  if (ytPlayFirst) {
    const query = (ytPlayFirst[1] ?? ytPlayFirst[2] ?? '')
      .trim()
      .replace(/\s+on\s+youtube$/i, '')
      .trim();
    if (query && !/^(?:video|result|one|it)$/i.test(query)) {
      return buildResult(original, normalized, correlationId, {
        intent: 'multi_step',
        target: 'YouTube',
        parameters: { query, position: 1, searchQuery: query },
        confidence: 0.95,
        requiresClarification: false,
        clarificationQuestion: null,
        executionLocation: 'hybrid',
        requiresApproval: false,
        proposedSteps: [
          {
            id: 1,
            action: 'open_website',
            description: 'Open YouTube',
            handler: 'device',
            parameters: { url: 'https://www.youtube.com/', target: 'YouTube' },
            afterSuccessOf: null,
            requiresApproval: false,
          },
          {
            id: 2,
            action: 'search_youtube',
            description: `Search YouTube for "${query}"`,
            handler: 'youtube-search',
            parameters: { query, maxResults: 5, position: 1 },
            afterSuccessOf: 1,
            requiresApproval: false,
          },
          {
            id: 3,
            action: 'play_video',
            description: 'Select the first valid result and request playback via device companion',
            handler: 'device',
            parameters: { position: 1, sourceStepId: 2 },
            afterSuccessOf: 2,
            requiresApproval: false,
          },
        ],
      });
    }
  }

  // 3. Explicit YouTube video search ("Search Python tutorials on YouTube")
  const ytSearch = normalized.match(
    /^(?:search\s+(?:for\s+)?(.+?)\s+on\s+youtube|youtube\s+search\s+(?:for\s+)?(.+?)|find\s+(.+?)\s+(?:videos?|tutorials?)\s+on\s+youtube)$/i,
  );
  if (ytSearch) {
    const query = (ytSearch[1] ?? ytSearch[2] ?? ytSearch[3] ?? '').trim();
    if (query) {
      return buildResult(original, normalized, correlationId, {
        intent: 'search_video',
        target: 'YouTube',
        parameters: { searchQuery: query, query },
        confidence: 0.96,
        requiresClarification: false,
        clarificationQuestion: null,
        executionLocation: 'backend',
        requiresApproval: false,
        proposedSteps: [
          {
            id: 1,
            action: 'search_youtube',
            description: `Search YouTube for "${query}"`,
            handler: 'youtube-search',
            parameters: { query, maxResults: 5 },
            afterSuccessOf: null,
            requiresApproval: false,
          },
        ],
      });
    }
  }

  // 4. Open exact known website ("Hi Mama, open YouTube" -> open_website, searchQuery: null!)
  const openMatch = normalized.match(/^(?:open|launch|go\s+to|visit|teruvu|kholo)\s+(?:the\s+)?(.+)$/i);
  if (openMatch) {
    const rawTarget = openMatch[1].trim().replace(/\s+website$/i, '').replace(/\s+app$/i, '');
    const key = rawTarget.toLowerCase();

    // Preserve explicit native desktop app intent (e.g., "Open WhatsApp desktop app")
    const wantsDesktopApp = /\s+desktop$/i.test(key);
    const desktopBaseKey = key.replace(/\s+desktop$/i, '').trim();
    if (
      /^vs\s*code$|^notepad$|^calculator$|^chrome$|^spotify$|^terminal$|^explorer$/i.test(rawTarget) ||
      (wantsDesktopApp && desktopBaseKey === 'whatsapp')
    ) {
      const appTarget = wantsDesktopApp && desktopBaseKey === 'whatsapp' ? 'whatsapp' : rawTarget;
      return buildResult(original, normalized, correlationId, {
        intent: 'open_application',
        target: appTarget,
        parameters: { application: appTarget, searchQuery: null },
        confidence: 0.93,
        requiresClarification: false,
        clarificationQuestion: null,
        executionLocation: 'device_companion',
        requiresApproval: false,
        proposedSteps: [
          {
            id: 1,
            action: 'open_application',
            description: `Request device companion to open ${appTarget}`,
            handler: 'device',
            parameters: { application: appTarget },
            afterSuccessOf: null,
            requiresApproval: false,
          },
        ],
      });
    }

    if (Object.hasOwn(KNOWN_SITES, key)) {
      const site = KNOWN_SITES[key];
      return buildResult(original, normalized, correlationId, {
        intent: 'open_website',
        target: site.displayName,
        parameters: { url: site.url, searchQuery: null },
        confidence: 0.98,
        requiresClarification: false,
        clarificationQuestion: null,
        executionLocation: 'browser',
        requiresApproval: false,
        proposedSteps: [
          {
            id: 1,
            action: 'open_website',
            description: `Open ${site.displayName}`,
            handler: 'device',
            parameters: { url: site.url, target: site.displayName },
            afterSuccessOf: null,
            requiresApproval: false,
          },
        ],
      });
    }

    // Ambiguous single-word unknown open request (e.g. "open it", "open portal", "open that app")
    if (/^(it|that|this|the app|app|website|site|page|link|portal)$/i.test(key)) {
      return buildResult(original, normalized, correlationId, {
        intent: 'clarification_needed',
        target: null,
        parameters: { ambiguousTarget: rawTarget },
        confidence: 0.25,
        requiresClarification: true,
        clarificationQuestion: 'Which specific app or website would you like me to open?',
        executionLocation: 'backend',
        requiresApproval: false,
        proposedSteps: [],
      });
    }

    // Unfamiliar website -> verified web research!
    return buildResult(original, normalized, correlationId, {
      intent: 'search_web',
      target: rawTarget,
      parameters: { query: rawTarget, discoverOfficial: /\bofficial\b/i.test(original) },
      confidence: 0.8,
      requiresClarification: false,
      clarificationQuestion: null,
      executionLocation: 'backend',
      requiresApproval: false,
      proposedSteps: [
        {
          id: 1,
          action: 'research',
          description: `Find verified official URL for "${rawTarget}"`,
          handler: 'companion.research',
          parameters: { query: rawTarget },
          afterSuccessOf: null,
          requiresApproval: false,
        },
      ],
    });
  }

  // 5. Verified web research queries
  if (/^(?:find|research|look\s+up|search\s+(?:the\s+)?web\s+for)\s+/i.test(normalized)) {
    const query = normalized.replace(/^(?:find|research|look\s+up|search\s+(?:the\s+)?web\s+for)\s+/i, '').trim();
    return buildResult(original, normalized, correlationId, {
      intent: 'search_web',
      target: query.slice(0, 120),
      parameters: { query, searchQuery: query },
      confidence: 0.88,
      requiresClarification: false,
      clarificationQuestion: null,
      executionLocation: 'backend',
      requiresApproval: false,
      proposedSteps: [
        {
          id: 1,
          action: 'research',
          description: `Research "${query}"`,
          handler: 'companion.research',
          parameters: { query },
          afterSuccessOf: null,
          requiresApproval: false,
        },
      ],
    });
  }

  // 6. Memory commands (EN / TE / HI)
  if (/^(?:remember(?:\s+that)?|call\s+me|when\s+i\s+say|forget\s+|what\s+do\s+you\s+remember|yaad\s+rakh|gurthu\s+pettuko)/i.test(normalized)) {
    return buildResult(original, normalized, correlationId, {
      intent: 'memory_command',
      target: 'memory',
      parameters: { command: normalized },
      confidence: 0.92,
      requiresClarification: false,
      clarificationQuestion: null,
      executionLocation: 'backend',
      requiresApproval: false,
      proposedSteps: [],
    });
  }

  // 7. Accessibility / preference voice shortcuts
  if (/^(?:explain\s+(?:this\s+)?more\s+slowly|use\s+simple\s+words|explain\s+(?:this\s+)?in\s+(?:telugu|hindi|english)|speak\s+(?:slower|faster))/i.test(normalized)) {
    return buildResult(original, normalized, correlationId, {
      intent: 'preference_update',
      target: 'user_preferences',
      parameters: { instruction: normalized },
      confidence: 0.9,
      requiresClarification: false,
      clarificationQuestion: null,
      executionLocation: 'hybrid',
      requiresApproval: false,
      proposedSteps: [],
    });
  }

  // 8. Multilingual calendar / tasks / email / drive read intents
  if (/\b(calendar|meetings?|schedule|kal\s+ke\s+meetings?|eeroju\s+meetings?)\b/i.test(lower)) {
    const isWrite = /\b(create|prepare|add|update|reschedule|delete|cancel|book)\b/i.test(lower);
    return buildResult(original, normalized, correlationId, {
      intent: isWrite ? 'calendar_write' : 'calendar_read',
      target: 'google_calendar',
      parameters: { query: normalized },
      confidence: 0.87,
      requiresClarification: false,
      clarificationQuestion: null,
      executionLocation: 'backend',
      requiresApproval: isWrite,
      proposedSteps: [],
    });
  }

  if (/\b(today'?s?\s+tasks?|my\s+tasks?|tasks?\s+cheppu|pending\s+tasks?)\b/i.test(lower)) {
    return buildResult(original, normalized, correlationId, {
      intent: 'tasks_read',
      target: 'agentx',
      parameters: { query: normalized },
      confidence: 0.9,
      requiresClarification: false,
      clarificationQuestion: null,
      executionLocation: 'backend',
      requiresApproval: false,
      proposedSteps: [],
    });
  }

  if (/\b(gmail|emails?|inbox|unread\s+mails?)\b/i.test(lower)) {
    const isWrite = /\b(send|reply|forward|compose|email\s+to)\b/i.test(lower) && !/\bdraft\b/i.test(lower);
    return buildResult(original, normalized, correlationId, {
      intent: isWrite ? 'email_write' : 'email_read',
      target: 'gmail',
      parameters: { query: normalized },
      confidence: 0.86,
      requiresClarification: false,
      clarificationQuestion: null,
      executionLocation: 'backend',
      requiresApproval: isWrite,
      proposedSteps: [],
    });
  }

  if (/\b(google\s+drive|drive\s+files?|assignment\s+in\s+drive)\b/i.test(lower)) {
    return buildResult(original, normalized, correlationId, {
      intent: 'drive_read',
      target: 'google_drive',
      parameters: { query: normalized },
      confidence: 0.85,
      requiresClarification: false,
      clarificationQuestion: null,
      executionLocation: 'backend',
      requiresApproval: false,
      proposedSteps: [],
    });
  }

  if (/\b(reminders?|yaad\s+dila)\b/i.test(lower)) {
    return buildResult(original, normalized, correlationId, {
      intent: 'reminders_read',
      target: 'agentx',
      parameters: { query: normalized },
      confidence: 0.84,
      requiresClarification: false,
      clarificationQuestion: null,
      executionLocation: 'backend',
      requiresApproval: false,
      proposedSteps: [],
    });
  }

  // 9. Follow-up conversational turns ("repeat the previous answer", "tell me more", "what about tomorrow?")
  if (
    /^(?:repeat|say\s+that\s+again|tell\s+me\s+more|and\s+(?:tomorrow|next\s+week|drive|calendar)\??|what\s+about\s+)/i.test(
      normalized,
    )
  ) {
    return buildResult(original, normalized, correlationId, {
      intent: 'follow_up',
      target: null,
      parameters: { usesPriorContext: true },
      confidence: options.hasConversationContext ? 0.85 : 0.45,
      requiresClarification: !options.hasConversationContext,
      clarificationQuestion: options.hasConversationContext
        ? null
        : 'I do not have a previous message in this conversation yet. Could you clarify what you would like to follow up on?',
      executionLocation: 'backend',
      requiresApproval: false,
      proposedSteps: [],
    });
  }

  // 10. General natural-language chat (handled by Gemini orchestrator)
  return buildResult(original, normalized, correlationId, {
    intent: 'general_chat',
    target: null,
    parameters: {},
    confidence: 0.7,
    requiresClarification: false,
    clarificationQuestion: null,
    executionLocation: 'backend',
    requiresApproval: false,
    proposedSteps: [],
  });
}
