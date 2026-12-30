import type { PreferredLanguage } from './agentx';

export type IntelligencePhase =
  | 'idle'
  | 'listening'
  | 'understanding'
  | 'clarifying'
  | 'researching'
  | 'checking_sources'
  | 'preparing_answer';

export type VerificationStatus =
  | 'verified_official'
  | 'partially_verified'
  | 'conflicting'
  | 'unable_to_verify'
  | 'general_guidance';

export type ResearchDomain =
  | 'hackathon'
  | 'education'
  | 'government_scheme'
  | 'scholarship'
  | 'tech'
  | 'news'
  | 'career'
  | 'business'
  | 'product'
  | 'everyday';

export interface IntelligenceSourceRef {
  label: string;
  url: string;
  title?: string;
  ok?: boolean;
  snippet?: string;
  retrievedAt?: string;
}

export interface ClarificationSession {
  domain: ResearchDomain;
  originalQuery: string;
  answers: Record<string, string>;
  askedKeys: string[];
  currentKey: string;
  currentQuestion: string;
  optional: boolean;
}

export interface ConversationContextMemory {
  lastTopic: string;
  lastDomain: ResearchDomain;
  lastRecommendations: Array<{
    index: number;
    title: string;
    detail: string;
    url?: string;
  }>;
  lastAnswerSummary: string;
  preferredLanguage: PreferredLanguage;
}

export interface StructuredResearchAnswer {
  understood: string;
  verificationStatus: VerificationStatus;
  verifiedFacts: string[];
  simpleExplanation: string;
  recommendedSolution: string;
  stepByStepPlan: string[];
  toolsAndBudget: string;
  limitations: string;
  sources: IntelligenceSourceRef[];
  spokenSummary: string;
}

/**
 * Backend API Contracts (FastAPI Teammate Handover)
 */
export interface BackendIntelligenceStatusResponse {
  aiConfigured: boolean;
  liveResearchAvailable: boolean;
  cacheEntries?: number;
}

export interface BackendIntelligenceResearchRequest {
  query: string;
  domain: ResearchDomain | 'general';
  targetUrl?: string;
  language?: PreferredLanguage;
  answers?: Record<string, string>;
}

export interface BackendIntelligenceResearchResponse {
  ok: boolean;
  query: string;
  domain: string;
  verificationStatus: VerificationStatus;
  aiConfigured: boolean;
  sources: IntelligenceSourceRef[];
  retrievedAt: string;
  summary: string;
  limitations: string;
}
