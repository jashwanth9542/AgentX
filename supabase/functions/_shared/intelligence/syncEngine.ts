/**
 * Phase 4: Cross-device synchronization helpers.
 * Supports cursor/updated-since incremental sync, deduplication, revision
 * checks, and explicit exclusion of sensitive/ephemeral device data.
 */

import { AgentXError } from './errors.ts';

export const SYNC_ENTITIES = [
  'conversations',
  'messages',
  'tasks',
  'approvals',
  'reminders',
  'notifications',
  'memories',
  'preferences',
  'routines',
] as const;

export type SyncEntity = (typeof SYNC_ENTITIES)[number];

export const EXCLUDED_SYNC_DATA = [
  'microphone_recordings',
  'raw_screen_captures',
  'local_filesystem_contents',
  'device_credentials',
  'authentication_tokens',
  'unconsented_clipboard',
] as const;

export interface SyncRequest {
  updatedSince: string | null;
  cursor: string | null;
  limit: number;
  entities: SyncEntity[];
  conversationId: string | null;
}

const SYNC_ENTITY_SET = new Set<string>(SYNC_ENTITIES);

export function validateSyncRequest(raw: Record<string, unknown>): SyncRequest {
  let updatedSince: string | null = null;
  if (raw.updatedSince !== undefined && raw.updatedSince !== null && String(raw.updatedSince).trim() !== '') {
    const d = new Date(String(raw.updatedSince));
    if (Number.isNaN(d.getTime())) {
      throw new AgentXError('INVALID_INPUT', 'updatedSince must be a valid ISO-8601 timestamp.');
    }
    updatedSince = d.toISOString();
  }

  const cursor = typeof raw.cursor === 'string' && raw.cursor.trim() ? raw.cursor.trim().slice(0, 120) : null;
  const rawLimit = Number(raw.limit ?? 50);
  const limit = Math.min(Math.max(1, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 50), 100);

  let entities: SyncEntity[] = [...SYNC_ENTITIES];
  if (Array.isArray(raw.entities) && raw.entities.length > 0) {
    entities = raw.entities
      .map((e) => String(e).trim().toLowerCase())
      .filter((e): e is SyncEntity => SYNC_ENTITY_SET.has(e));
    if (entities.length === 0) {
      throw new AgentXError('INVALID_INPUT', 'No valid sync entities specified.');
    }
  }

  const conversationId =
    typeof raw.conversationId === 'string' && raw.conversationId.trim() ? raw.conversationId.trim() : null;

  return { updatedSince, cursor, limit, entities, conversationId };
}

export function assertExpectedRevision(currentRevision: number, expectedRevision: number): void {
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
    throw new AgentXError('INVALID_INPUT', 'revision must be a non-negative integer.');
  }
  if (currentRevision !== expectedRevision) {
    throw new AgentXError(
      'REVISION_CONFLICT',
      `State revision mismatch (expected ${expectedRevision}, current ${currentRevision}). Reload and reconcile before saving.`,
      { details: { currentRevision, expectedRevision } },
    );
  }
}

export function deduplicateById<T extends { id?: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (item.id) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
    }
    out.push(item);
  }
  return out;
}
