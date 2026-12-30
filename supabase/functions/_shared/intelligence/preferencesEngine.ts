/**
 * Phase 9: Accessibility & personalization preferences validation.
 * Reuses `public.user_preferences` + additive columns from migration 0016.
 */

import { AgentXError } from './errors.ts';
import { hasControlChars } from '../validation.ts';

export const USER_MODES = ['student', 'parent', 'senior', 'professional', 'general'] as const;
export type CompanionUserMode = (typeof USER_MODES)[number];

export const EXPLANATION_LEVELS = ['simple', 'standard', 'detailed'] as const;
export type ExplanationLevel = (typeof EXPLANATION_LEVELS)[number];

export interface ValidatedPreferencePatch {
  language?: 'en' | 'te' | 'hi';
  assistant_name?: string;
  assistant_voice_speed?: number;
  assistant_voice_uri?: string | null;
  explanation_complexity?: ExplanationLevel;
  large_text_enabled?: boolean;
  high_contrast_enabled?: boolean;
  hands_free_enabled?: boolean;
  screen_reader_enabled?: boolean;
  user_mode?: CompanionUserMode;
  communication_style?: string;
}

export function validatePreferencePatch(raw: Record<string, unknown>): ValidatedPreferencePatch {
  const patch: ValidatedPreferencePatch = {};

  if (raw.language !== undefined) {
    const lang = String(raw.language).trim().toLowerCase();
    const mapped = lang === 'telugu' ? 'te' : lang === 'hindi' ? 'hi' : lang === 'english' ? 'en' : lang;
    if (!['en', 'te', 'hi'].includes(mapped)) {
      throw new AgentXError('INVALID_INPUT', 'language must be en, te, or hi.');
    }
    patch.language = mapped as 'en' | 'te' | 'hi';
  }

  if (raw.assistantName !== undefined) {
    const name = String(raw.assistantName).trim();
    if (name.length < 1 || name.length > 32 || hasControlChars(name)) {
      throw new AgentXError('INVALID_INPUT', 'assistantName must be 1..32 printable characters.');
    }
    patch.assistant_name = name;
  }

  if (raw.speakingSpeed !== undefined) {
    const speed = Number(raw.speakingSpeed);
    if (!Number.isFinite(speed) || speed < 0.6 || speed > 1.8) {
      throw new AgentXError('INVALID_INPUT', 'speakingSpeed must be between 0.60 and 1.80.');
    }
    patch.assistant_voice_speed = Number(speed.toFixed(2));
  }

  if (raw.preferredVoiceId !== undefined) {
    const v = raw.preferredVoiceId === null ? null : String(raw.preferredVoiceId).trim().slice(0, 120);
    patch.assistant_voice_uri = v || null;
  }

  if (raw.explanationComplexity !== undefined) {
    const c = String(raw.explanationComplexity).trim().toLowerCase();
    if (!EXPLANATION_LEVELS.includes(c as ExplanationLevel)) {
      throw new AgentXError('INVALID_INPUT', 'explanationComplexity must be simple, standard, or detailed.');
    }
    patch.explanation_complexity = c as ExplanationLevel;
  }

  if (raw.largeText !== undefined) patch.large_text_enabled = Boolean(raw.largeText);
  if (raw.highContrast !== undefined) patch.high_contrast_enabled = Boolean(raw.highContrast);
  if (raw.handsFree !== undefined) patch.hands_free_enabled = Boolean(raw.handsFree);
  if (raw.screenReader !== undefined) patch.screen_reader_enabled = Boolean(raw.screenReader);

  if (raw.userMode !== undefined) {
    const mode = String(raw.userMode).trim().toLowerCase();
    if (!USER_MODES.includes(mode as CompanionUserMode)) {
      throw new AgentXError('INVALID_INPUT', 'userMode must be student, parent, senior, professional, or general.');
    }
    patch.user_mode = mode as CompanionUserMode;
  }

  if (raw.communicationStyle !== undefined) {
    const style = String(raw.communicationStyle).trim().slice(0, 120);
    if (hasControlChars(style)) {
      throw new AgentXError('INVALID_INPUT', 'Invalid characters in communicationStyle.');
    }
    patch.communication_style = style;
  }

  return patch;
}
