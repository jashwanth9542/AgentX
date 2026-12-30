import type { DiscoveredAppEntry, PersonalShortcut } from '../types/platform';
import { SUPPORTED_APPS, validatePublicHttpsUrl } from './appLauncher';

const SHORTCUTS_STORAGE_KEY = 'agentx_personal_shortcuts_v1';

export function getShortcutsStorageKey(accountId = 'guest'): string {
  return accountId === 'guest'
    ? SHORTCUTS_STORAGE_KEY
    : `${SHORTCUTS_STORAGE_KEY}::${accountId}`;
}

export function loadPersonalShortcuts(accountId = 'guest'): PersonalShortcut[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(getShortcutsStorageKey(accountId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as PersonalShortcut[]) : [];
  } catch {
    return [];
  }
}

export function savePersonalShortcuts(
  shortcuts: PersonalShortcut[],
  accountId = 'guest'
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      getShortcutsStorageKey(accountId),
      JSON.stringify(shortcuts)
    );
  } catch {
    // Ignore quota errors
  }
}

/**
 * Builds a unified searchable index from:
 * 1. User-saved personal shortcuts
 * 2. Verified web destinations
 * 3. Optional Windows discovered shortcuts (passed in when bridge is active)
 */
export function buildSearchableAppIndex(
  shortcuts: PersonalShortcut[],
  windowsApps: DiscoveredAppEntry[] = []
): DiscoveredAppEntry[] {
  const shortcutEntries: DiscoveredAppEntry[] = shortcuts.map((s) => ({
    id: s.id,
    name: s.name,
    aliases: [s.name.toLowerCase()],
    source: 'shortcut',
    destination: s.destination,
  }));

  const webEntries: DiscoveredAppEntry[] = Object.values(SUPPORTED_APPS).map(
    (app) => ({
      id: app.id,
      name: app.label,
      aliases: [app.label.toLowerCase(), app.id.replace(/_/g, ' ')],
      source: 'verified_web',
      destination: app.url,
    })
  );

  return [...shortcutEntries, ...windowsApps, ...webEntries];
}

export interface UniversalResolutionResult {
  status: 'resolved' | 'ambiguous' | 'needs_search';
  entry?: DiscoveredAppEntry;
  candidates?: DiscoveredAppEntry[];
  explicitUrl?: string;
  searchFallbackUrl?: string;
}

/**
 * Resolves "Open [website or platform name]" in priority order:
 * 1. User-saved trusted shortcuts
 * 2. Verified known destinations / installed app index (exact & fuzzy)
 * 3. Explicitly supplied HTTPS URL
 * 4. Web search fallback (never blindly guesses .com domains)
 */
export function resolveUniversalDestination(
  rawTarget: string,
  index: DiscoveredAppEntry[]
): UniversalResolutionResult {
  const cleaned = rawTarget
    .trim()
    .replace(/^(?:the|a|an|my)\s+/i, '')
    .replace(/\s+(?:website|site|app|application|portal)$/i, '')
    .trim();
  const lower = cleaned.toLowerCase();

  if (!lower) {
    return { status: 'needs_search' };
  }

  // 1 & 2. Exact match in index (shortcuts first)
  const exact = index.find(
    (item) =>
      item.name.toLowerCase() === lower || item.aliases.includes(lower)
  );
  if (exact) {
    return { status: 'resolved', entry: exact };
  }

  // 3. Fuzzy / partial match
  const fuzzyMatches = index.filter(
    (item) =>
      item.name.toLowerCase().includes(lower) ||
      lower.includes(item.name.toLowerCase()) ||
      item.aliases.some((a) => a.includes(lower) || lower.includes(a))
  );

  if (fuzzyMatches.length === 1) {
    return { status: 'resolved', entry: fuzzyMatches[0] };
  }
  if (fuzzyMatches.length > 1) {
    return { status: 'ambiguous', candidates: fuzzyMatches.slice(0, 4) };
  }

  // 4. Explicitly supplied HTTPS URL
  const validHttps = validatePublicHttpsUrl(cleaned);
  if (validHttps) {
    return {
      status: 'resolved',
      explicitUrl: validHttps,
      entry: {
        id: 'explicit_https',
        name: new URL(validHttps).hostname,
        aliases: [],
        source: 'verified_web',
        destination: validHttps,
        requiresConfirmation: true,
      },
    };
  }

  // 5. Never blindly append .com — offer safe Google search fallback
  return {
    status: 'needs_search',
    searchFallbackUrl: `https://www.google.com/search?q=${encodeURIComponent(cleaned)}`,
  };
}

/**
 * Parses shortcut teaching commands like:
 * - "Remember this as my college portal"
 * - "Call this website my attendance portal"
 * - "Save https://erp.college.edu as my college portal"
 */
export function parseShortcutTeachCommand(
  rawText: string,
  currentContextUrl?: string
): { matched: boolean; name?: string; destination?: string } {
  const cleaned = rawText.trim().replace(/[.!?]+$/, '');
  const saveExplicit = cleaned.match(
    /^(?:save|remember)\s+(https?:\/\/\S+)\s+as\s+(?:my\s+)?(.+)$/i
  );
  if (saveExplicit) {
    const valid = validatePublicHttpsUrl(saveExplicit[1]);
    if (valid) {
      return { matched: true, destination: valid, name: saveExplicit[2].trim() };
    }
  }

  const contextMatch = cleaned.match(
    /^(?:remember\s+this\s+as|call\s+this\s+(?:website|page|site)\s+|save\s+this\s+as)\s*(?:my\s+)?(.+)$/i
  );
  if (contextMatch) {
    return {
      matched: true,
      name: contextMatch[1].trim(),
      destination: currentContextUrl,
    };
  }
  return { matched: false };
}
