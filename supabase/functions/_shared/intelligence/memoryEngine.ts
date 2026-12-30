/**
 * Phase 3: Advanced Personal Memory helpers.
 * Reuses the existing `public.memories` table without duplicating storage.
 * Enforces category allowlists, sensitive-credential rejection, duplicate/conflict
 * detection, expiry handling, relevance scoring, and bounded prompt injection.
 */

import { hasControlChars } from '../validation.ts';

export const MEMORY_CATEGORIES = [
  // Legacy Phase 1–9 categories (preserved for backward compatibility)
  'preferred_name',
  'language',
  'study_preferences',
  'academic_subjects',
  'working_hours',
  'communication_preferences',
  'frequent_apps',
  'project_context',
  'custom',
  // Extended Phase 3 companion categories
  'personal_profile',
  'education',
  'college',
  'career_goals',
  'learning_preferences',
  'preferred_language',
  'assistant_name',
  'communication_style',
  'favorite_apps',
  'favorite_websites',
  'accessibility_preferences',
  'daily_routines',
  'voice_shortcuts',
  'frequently_used_commands',
  'user_aliases',
] as const;

export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

export interface MemoryRecord {
  id?: string;
  user_id?: string;
  category: string;
  key: string;
  value: string;
  source?: string;
  confirmed?: boolean;
  expires_at?: string | null;
  updated_at?: string;
  created_at?: string;
}

const MEMORY_CATEGORY_SET = new Set<string>(MEMORY_CATEGORIES);

const SENSITIVE_MEMORY_RE =
  /\b(password|passcode|otp|one[- ]time[- ]code|api[_ -]?key|secret|private[_ -]?key|cvv|pin\s*(?:is|:)?\s*\d{4,6}|card\s*number|bank\s*account|ifsc|upi\s*pin|aadhaar|pan\s*card|passport|cookie|session\s*token|access\s*token|refresh\s*token|oauth\s*token)\b|sk-[a-z0-9]{16,}|AIza[0-9A-Za-z\-_]{20,}|ya29\.[0-9A-Za-z\-_]+|eyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+|-----BEGIN\s+[A-Z ]*PRIVATE\s+KEY-----/i;

export function isSensitiveMemoryContent(key: string, value: string): boolean {
  return SENSITIVE_MEMORY_RE.test(`${key} ${value}`);
}

export function normalizeMemoryInput(input: {
  category?: unknown;
  key?: unknown;
  value?: unknown;
  expiresAt?: unknown;
}): { ok: true; category: MemoryCategory; key: string; value: string; expiresAt: string | null } | { ok: false; code: string; reason: string } {
  const rawCategory = String(input.category ?? 'custom').trim().toLowerCase();
  const category = (MEMORY_CATEGORY_SET.has(rawCategory) ? rawCategory : 'custom') as MemoryCategory;
  const key = String(input.key ?? '').trim().slice(0, 120);
  const value = String(input.value ?? '').trim().slice(0, 2000);

  if (!key || !value) {
    return { ok: false, code: 'INVALID_INPUT', reason: 'Memory key and value are required.' };
  }
  if (hasControlChars(key, true) || hasControlChars(value, true)) {
    return { ok: false, code: 'INVALID_INPUT', reason: 'Memory content contains disallowed control characters.' };
  }
  if (isSensitiveMemoryContent(key, value)) {
    return {
      ok: false,
      code: 'PERMISSION_DENIED',
      reason: 'Sensitive credentials, tokens, OTPs, banking details, and private keys cannot be stored in memory.',
    };
  }

  let expiresAt: string | null = null;
  if (input.expiresAt !== undefined && input.expiresAt !== null && String(input.expiresAt).trim() !== '') {
    const d = new Date(String(input.expiresAt));
    if (Number.isNaN(d.getTime()) || d.getTime() <= Date.now()) {
      return { ok: false, code: 'INVALID_INPUT', reason: 'expiresAt must be a valid future ISO timestamp.' };
    }
    expiresAt = d.toISOString();
  }

  return { ok: true, category, key, value, expiresAt };
}

export function detectDuplicateOrConflict(
  existing: MemoryRecord[],
  candidate: { category: string; key: string; value: string },
): { status: 'new' | 'duplicate' | 'conflict'; matched?: MemoryRecord } {
  const targetCat = candidate.category.toLowerCase();
  const targetKey = candidate.key.trim().toLowerCase();
  const targetVal = candidate.value.trim().toLowerCase();

  for (const row of existing) {
    if (row.category.toLowerCase() === targetCat && row.key.trim().toLowerCase() === targetKey) {
      if (row.value.trim().toLowerCase() === targetVal) {
        return { status: 'duplicate', matched: row };
      }
      return { status: 'conflict', matched: row };
    }
  }
  return { status: 'new' };
}

export function selectRelevantMemories(
  memories: MemoryRecord[],
  query: string,
  options?: { maxItems?: number; maxChars?: number; nowMs?: number },
): { selected: MemoryRecord[]; contextLine: string } {
  const nowMs = options?.nowMs ?? Date.now();
  const maxItems = options?.maxItems ?? 8;
  const maxChars = options?.maxChars ?? 1600;

  const active = memories.filter((m) => {
    if (m.expires_at && new Date(m.expires_at).getTime() <= nowMs) return false;
    return true;
  });

  const qTokens = new Set(
    query
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3),
  );

  const alwaysRelevant = new Set([
    'preferred_name',
    'language',
    'preferred_language',
    'assistant_name',
    'communication_style',
    'communication_preferences',
  ]);

  const scored = active
    .map((m) => {
      const hay = `${m.category} ${m.key} ${m.value}`.toLowerCase();
      let score = alwaysRelevant.has(m.category) ? 2 : 0;
      for (const tok of qTokens) {
        if (hay.includes(tok)) score += 3;
      }
      return { m, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const ta = a.m.updated_at ? Date.parse(a.m.updated_at) : 0;
      const tb = b.m.updated_at ? Date.parse(b.m.updated_at) : 0;
      return tb - ta;
    })
    .slice(0, maxItems);

  const selected: MemoryRecord[] = [];
  const parts: string[] = [];
  let chars = 0;
  for (const { m } of scored) {
    const part = `[${m.category}] ${m.key}: ${m.value}`;
    if (chars + part.length > maxChars) break;
    selected.push(m);
    parts.push(part);
    chars += part.length;
  }

  return {
    selected,
    contextLine:
      parts.length > 0 ? `Relevant user memories: ${parts.join('; ')}` : 'Saved user memories: none relevant',
  };
}
