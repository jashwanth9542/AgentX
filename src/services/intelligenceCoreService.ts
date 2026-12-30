import type { PreferredLanguage } from '../types/agentx';
import type {
  ClarificationSession,
  ConversationContextMemory,
  IntelligenceSourceRef,
  ResearchDomain,
  StructuredResearchAnswer,
  VerificationStatus,
} from '../types/intelligence';
import { apiClient } from './apiClient';

interface ClarificationQuestionDef {
  key: string;
  question: string;
  optional: boolean;
}

const DOMAIN_QUESTIONS: Record<ResearchDomain, ClarificationQuestionDef[]> = {
  hackathon: [
    {
      key: 'hackathon_name',
      question: 'Which hackathon are you participating in?',
      optional: false,
    },
    {
      key: 'edition_category',
      question: 'Which edition and category (software or hardware) are you interested in?',
      optional: false,
    },
    {
      key: 'tech_stack',
      question: 'What technologies or programming languages are you comfortable with? (You can say "skip")',
      optional: true,
    },
  ],
  education: [
    { key: 'exam_or_subject', question: 'Which exam or subject are you preparing for?', optional: false },
    { key: 'timeframe', question: 'How much time do you have before your exam or goal?', optional: true },
  ],
  scholarship: [
    { key: 'level', question: 'Which education level or state/central scholarship are you looking for?', optional: false },
  ],
  government_scheme: [
    { key: 'state_or_group', question: 'Which state or category (student, farmer, senior, business) is this scheme for?', optional: false },
  ],
  tech: [
    { key: 'goal', question: 'What are you trying to build or fix, and which stack are you using?', optional: false },
  ],
  career: [
    { key: 'field', question: 'Which role or field are you targeting, and what is your current skill level?', optional: false },
  ],
  business: [
    { key: 'budget', question: 'What is your approximate budget and target audience?', optional: true },
  ],
  product: [
    { key: 'criteria', question: 'What is your budget and main priority (performance, battery, durability)?', optional: false },
  ],
  news: [],
  everyday: [],
};

const OFFICIAL_LINKS_BY_DOMAIN: Record<ResearchDomain, IntelligenceSourceRef[]> = {
  hackathon: [
    { label: 'Smart India Hackathon (Official)', url: 'https://www.sih.gov.in/' },
  ],
  scholarship: [
    { label: 'National Scholarship Portal (Official)', url: 'https://scholarships.gov.in/' },
  ],
  government_scheme: [
    { label: 'National Portal of India (Official)', url: 'https://www.india.gov.in/' },
    { label: 'MyScheme Government Portal', url: 'https://www.myscheme.gov.in/' },
  ],
  education: [
    { label: 'NCERT Official Portal', url: 'https://ncert.nic.in/' },
    { label: 'NTA Official Portal', url: 'https://www.nta.ac.in/' },
  ],
  tech: [
    { label: 'Python Official Docs', url: 'https://docs.python.org/3/' },
    { label: 'MDN Web Docs', url: 'https://developer.mozilla.org/' },
  ],
  news: [{ label: 'PIB India (Official Releases)', url: 'https://pib.gov.in/' }],
  career: [{ label: 'National Career Service (Official)', url: 'https://www.ncs.gov.in/' }],
  business: [{ label: 'Startup India (Official)', url: 'https://www.startupindia.gov.in/' }],
  product: [],
  everyday: [],
};

export function detectResearchDomain(text: string): ResearchDomain {
  const lower = text.toLowerCase();
  if (/\b(hackathon|sih|smart\s+india\s+hackathon|problem\s+statement)\b/i.test(lower)) {
    return 'hackathon';
  }
  if (/\b(scholarship|nsp|fellowship|tuition\s+grant)\b/i.test(lower)) {
    return 'scholarship';
  }
  if (/\b(scheme|yojana|ration|pension|pm\s+kisan|subsidy|government)\b/i.test(lower)) {
    return 'government_scheme';
  }
  if (/\b(exam|syllabus|jee|neet|gate|ugc|college|study|assignment|python|coding)\b/i.test(lower)) {
    return /\b(python|react|typescript|javascript|api|programming|bug|error)\b/i.test(lower)
      ? 'tech'
      : 'education';
  }
  if (/\b(job|resume|interview|career|internship)\b/i.test(lower)) return 'career';
  if (/\b(startup|business\s+idea|freelance)\b/i.test(lower)) return 'business';
  if (/\b(compare|vs\.?|best\s+laptop|best\s+phone)\b/i.test(lower)) return 'product';
  if (/\b(news|headline|latest\s+update)\b/i.test(lower)) return 'news';
  return 'everyday';
}

export function detectRequestedLanguageSwitch(
  text: string
): PreferredLanguage | null {
  const lower = text.toLowerCase();
  if (/\b(in\s+telugu|telugu\s+lo|తెలుగులో)\b/i.test(lower)) return 'te';
  if (/\b(in\s+hindi|hindi\s+mein|हिन्दी\s+में)\b/i.test(lower)) return 'hi';
  if (/\b(in\s+english|english\s+lo)\b/i.test(lower)) return 'en';
  return null;
}

function prefillAnswersFromQuery(domain: ResearchDomain, query: string): Record<string, string> {
  const lower = query.toLowerCase();
  const answers: Record<string, string> = {};
  if (domain === 'hackathon') {
    if (/\b(sih|smart\s+india\s+hackathon)\b/i.test(lower)) {
      answers.hackathon_name = 'Smart India Hackathon';
    }
    if (/\b(software|hardware)\b/i.test(lower)) {
      answers.edition_category = lower.includes('hardware') ? 'Hardware' : 'Software';
    }
    if (/\b(python|react|ai|ml|web|node|java|flutter)\b/i.test(lower)) {
      answers.tech_stack = query;
    }
  } else if (domain === 'education' || domain === 'tech') {
    if (query.trim().split(/\s+/).length >= 5) {
      answers.exam_or_subject = query;
      answers.goal = query;
    }
  }
  return answers;
}

/**
 * Evaluates whether a query needs clarification, asking ONE relevant question at a time.
 */
export function evaluateClarification(
  query: string,
  existingSession: ClarificationSession | null
): {
  needsClarification: boolean;
  session: ClarificationSession | null;
  completedAnswers?: Record<string, string>;
  domain: ResearchDomain;
} {
  // Continue an active clarification session
  if (existingSession) {
    const trimmed = query.trim();
    const isSkip = /^(skip|pass|any|anything|not sure)$/i.test(trimmed);
    const updatedAnswers = { ...existingSession.answers };
    if (!isSkip || existingSession.optional) {
      updatedAnswers[existingSession.currentKey] = isSkip ? 'Skipped' : trimmed;
    }
    const askedKeys = [...existingSession.askedKeys, existingSession.currentKey];
    const defs = DOMAIN_QUESTIONS[existingSession.domain] ?? [];
    const nextQ = defs.find(
      (q) => !askedKeys.includes(q.key) && !updatedAnswers[q.key]
    );
    if (nextQ) {
      return {
        needsClarification: true,
        domain: existingSession.domain,
        session: {
          ...existingSession,
          answers: updatedAnswers,
          askedKeys,
          currentKey: nextQ.key,
          currentQuestion: nextQ.question,
          optional: nextQ.optional,
        },
      };
    }
    return {
      needsClarification: false,
      session: null,
      completedAnswers: updatedAnswers,
      domain: existingSession.domain,
    };
  }

  // Clear direct questions with sufficient detail proceed immediately
  const domain = detectResearchDomain(query);
  const prefilled = prefillAnswersFromQuery(domain, query);
  const defs = DOMAIN_QUESTIONS[domain] ?? [];

  // Only ask clarifying questions when the request is genuinely ambiguous/short
  const isVeryShortOrBroad =
    query.trim().split(/\s+/).length <= 8 ||
    /\b(i\s+want\s+a\s+hackathon|find\s+me\s+a\s+hackathon|problem\s+statement|suggest\s+(?:a|some))\b/i.test(
      query
    );

  if (!isVeryShortOrBroad || defs.length === 0) {
    return { needsClarification: false, session: null, completedAnswers: prefilled, domain };
  }

  const firstMissing = defs.find((q) => !prefilled[q.key]);
  if (!firstMissing) {
    return { needsClarification: false, session: null, completedAnswers: prefilled, domain };
  }

  return {
    needsClarification: true,
    domain,
    session: {
      domain,
      originalQuery: query,
      answers: prefilled,
      askedKeys: [],
      currentKey: firstMissing.key,
      currentQuestion: firstMissing.question,
      optional: firstMissing.optional,
    },
  };
}

/**
 * Resolves follow-up references like "Explain the second one" or "Can we build it in three hours?".
 */
export function resolveContextualFollowup(
  query: string,
  memory: ConversationContextMemory | null
): { matched: boolean; resolvedPrompt: string; referencedTitle?: string } {
  if (!memory || memory.lastRecommendations.length === 0) {
    return { matched: false, resolvedPrompt: query };
  }
  const lower = query.toLowerCase();
  const ordinalMatch = lower.match(/\b(first|1st|second|2nd|third|3rd)\b/);
  if (ordinalMatch) {
    const idx =
      ordinalMatch[1].startsWith('first') || ordinalMatch[1] === '1st'
        ? 0
        : ordinalMatch[1].startsWith('second') || ordinalMatch[1] === '2nd'
        ? 1
        : 2;
    const item = memory.lastRecommendations[idx];
    if (item) {
      return {
        matched: true,
        referencedTitle: item.title,
        resolvedPrompt: `Regarding "${item.title}" (${item.detail}): ${query}`,
      };
    }
  }
  if (/\b(can\s+we\s+build\s+it|create\s+a\s+plan\s+for\s+it|explain\s+it\s+more\s+simply|give\s+me\s+an\s+example|explain\s+step\s+by\s+step|in\s+telugu|in\s+hindi)\b/i.test(lower)) {
    const first = memory.lastRecommendations[0];
    return {
      matched: true,
      referencedTitle: first?.title || memory.lastTopic,
      resolvedPrompt: `Follow-up on "${first?.title || memory.lastTopic}": ${query}`,
    };
  }
  return { matched: false, resolvedPrompt: query };
}

/**
 * Calls the backend Intelligence Core endpoint when Live Mode / FastAPI is available,
 * and falls back honestly with official clickable links when backend/AI is unavailable.
 */
export async function runIntelligenceResearch(params: {
  query: string;
  domain: ResearchDomain;
  answers?: Record<string, string>;
  language: PreferredLanguage;
  easyMode?: boolean;
}): Promise<StructuredResearchAnswer> {
  const { query, domain, answers, language, easyMode } = params;
  const officialLinks = OFFICIAL_LINKS_BY_DOMAIN[domain] ?? [];
  const contextSummary = answers
    ? Object.entries(answers)
        .map(([k, v]) => `${k}: ${v}`)
        .join(', ')
    : '';
  const combinedQuery = contextSummary ? `${query} (${contextSummary})` : query;

  // Attempt backend research if FastAPI is configured/reachable
  const token =
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_AGENTX_SESSION_TOKEN || 'agentx-local-dev-token';

  try {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 9000);
    const resp = await fetch(`${apiClient.baseUrl}/intelligence/research`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-agentx-token': token,
      },
      body: JSON.stringify({
        query: combinedQuery,
        domain,
      }),
      signal: controller.signal,
    });
    window.clearTimeout(timeoutId);

    if (resp.ok) {
      const data = (await resp.json()) as {
        verificationStatus: VerificationStatus;
        aiConfigured: boolean;
        sources: IntelligenceSourceRef[];
        summary: string;
        limitations: string;
      };
      const verifiedFacts = data.sources
        .filter((s) => s.ok && s.title)
        .map((s) => `${s.label || s.title}: Retrieved live from ${s.url}`);

      return {
        understood: combinedQuery,
        verificationStatus: data.verificationStatus,
        verifiedFacts:
          verifiedFacts.length > 0
            ? verifiedFacts
            : ['Live source content could not be extracted; verify via official links below.'],
        simpleExplanation: data.summary,
        recommendedSolution: data.aiConfigured
          ? data.summary
          : 'Live AI synthesis requires GEMINI_API_KEY configured on the Python backend. Use the verified official links below to review exact details.',
        stepByStepPlan: buildPracticalSteps(domain, easyMode),
        toolsAndBudget: '₹0 (Free open-source stack & official public portals)',
        limitations: data.limitations || 'Verify time-sensitive deadlines directly on the official portal.',
        sources: data.sources.length > 0 ? data.sources : officialLinks,
        spokenSummary: easyMode
          ? data.summary.slice(0, 140)
          : data.summary.slice(0, 220),
      };
    }
  } catch {
    // Fall through cleanly to honest offline/unconfigured response
  }

  const langHint =
    language === 'te'
      ? ' (Telugu mode active)'
      : language === 'hi'
      ? ' (Hindi mode active)'
      : '';

  return {
    understood: `${combinedQuery}${langHint}`,
    verificationStatus: 'unable_to_verify',
    verifiedFacts: [
      'Live backend research & Gemini synthesis are currently unavailable in standalone frontend mode.',
    ],
    simpleExplanation:
      domain === 'hackathon'
        ? 'I cannot retrieve live Smart India Hackathon problem statement IDs without an active backend connection, and I never invent official problem statements. You can open the official SIH portal below or connect the FastAPI backend.'
        : 'Live internet verification requires the local Python FastAPI backend (and GEMINI_API_KEY on the backend for AI synthesis).',
    recommendedSolution:
      officialLinks.length > 0
        ? 'Open the official source links below to verify current announcements, eligibility, and deadlines directly.'
        : 'Start the local FastAPI backend or clarify your specific goal so I can help build a local study/action plan.',
    stepByStepPlan: buildPracticalSteps(domain, easyMode),
    toolsAndBudget: '₹0 · Local planning + Official public portals',
    limitations:
      'Unable to verify live facts in frontend-only mode. No fabricated IDs, prices, or deadlines are shown.',
    sources: officialLinks,
    spokenSummary:
      'Live backend research is not connected right now. I have shared the official source links and practical next steps.',
  };
}

function buildPracticalSteps(domain: ResearchDomain, easyMode?: boolean): string[] {
  if (domain === 'hackathon') {
    const steps = [
      'Open the official SIH portal and filter by Software/Hardware category and your preferred theme.',
      'Shortlist 2 problem statements matching your team skills and available build time.',
      'Define a minimal working MVP (1 core workflow + live demo) before adding extras.',
    ];
    return easyMode ? steps.slice(0, 2) : steps;
  }
  return [
    'Review the official source link to confirm current dates and requirements.',
    'Break your goal into daily tasks inside Daily Assistant / Smart Planner.',
  ];
}

export function exportResearchAsMarkdown(answer: StructuredResearchAnswer): string {
  const lines = [
    '# AgentX Research Summary',
    '',
    `- **What I understood**: ${answer.understood}`,
    `- **Verification status**: ${answer.verificationStatus}`,
    '',
    '## Verified Information',
    ...answer.verifiedFacts.map((f) => `- ${f}`),
    '',
    '## Simple Explanation',
    answer.simpleExplanation,
    '',
    '## Recommended Solution',
    answer.recommendedSolution,
    '',
    '## Step-by-Step Plan',
    ...answer.stepByStepPlan.map((s, idx) => `${idx + 1}. ${s}`),
    '',
    `## Tools & Budget\n${answer.toolsAndBudget}`,
    '',
    `## Important Limitations\n${answer.limitations}`,
    '',
    '## Sources',
    ...answer.sources.map((s) => `- [${s.label}](${s.url})`),
  ];
  return lines.join('\n');
}
