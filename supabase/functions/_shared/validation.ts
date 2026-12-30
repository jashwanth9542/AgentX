const BLOCKED_SCHEMES = new Set(['javascript:', 'data:', 'vbscript:', 'file:', 'ftp:', 'blob:', 'chrome:', 'about:']);
const BLOCKED_HOSTS = new Set([
  'metadata.google.internal',
  'metadata',
  'instance-data',
  'metadata.azure.internal',
]);
const PRIVATE_HOST_RE = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^169\.254\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, // CGNAT 100.64.0.0/10
  /^0\.0\.0\.0$/,
  /^0\./,
  /^\d+$/, // Decimal integer IP obfuscation (e.g., 2130706433)
  /^0x[0-9a-f]+$/i, // Hex IP obfuscation
  /^\[?::1?\]?$/,
  /^\[?::ffff:/i,
  /^\[?f[cd][0-9a-f]{2}:/i,
  /^\[?fe80:/i,
  /\.local$/i,
  /\.internal$/i,
  /\.localhost$/i,
  /\.home\.arpa$/i,
];

export interface SafeUrlResult {
  ok: boolean;
  url?: string;
  domain?: string;
  reason?: string;
}

export function normalizeDomain(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^www\./, '').replace(/\.+$/, '');
}

export function hasControlChars(value: string, allowWhitespace = false): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (allowWhitespace && (code === 9 || code === 10 || code === 13)) continue;
    if (code <= 31 || code === 127) return true;
  }
  return false;
}

export function isSafePublicUrl(
  raw: string,
  options?: { requireHttps?: boolean },
): SafeUrlResult {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048 || hasControlChars(trimmed)) {
    return { ok: false, reason: 'Invalid or control-character URL.' };
  }
  const scheme = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*:)/)?.[1]?.toLowerCase();
  if (scheme && BLOCKED_SCHEMES.has(scheme)) {
    return { ok: false, reason: `Blocked scheme: ${scheme}` };
  }
  try {
    const parsed = new URL(scheme ? trimmed : `https://${trimmed}`);
    if (options?.requireHttps) {
      if (parsed.protocol !== 'https:') {
        return { ok: false, reason: 'Only HTTPS URLs are allowed.' };
      }
    } else if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, reason: 'Only http/https URLs allowed.' };
    }
    if (parsed.username || parsed.password) {
      return { ok: false, reason: 'Embedded credentials are blocked.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (!host || BLOCKED_HOSTS.has(host) || PRIVATE_HOST_RE.some((re) => re.test(host))) {
      return { ok: false, reason: 'Private/local/metadata host blocked.' };
    }
    // Block octal/hex dotted IPv4 obfuscation (e.g. 0177.0.0.1, 0x7f.0.0.1)
    if (host.split('.').every((part) => /^(0x[0-9a-f]+|0\d+|\d+)$/i.test(part))) {
      if (host.split('.').some((part) => /^0x/i.test(part) || (part.length > 1 && part.startsWith('0')))) {
        return { ok: false, reason: 'Obfuscated IP literal blocked.' };
      }
    }
    return { ok: true, url: parsed.toString(), domain: parsed.hostname.toLowerCase() };
  } catch {
    return { ok: false, reason: 'Invalid URL.' };
  }
}

export function sanitizeForLog(value: string, maxLen = 400): string {
  return value
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/AIzaSy[A-Za-z0-9_-]+/g, '[REDACTED_KEY]')
    .replace(/ya29\.[0-9A-Za-z\-_]+/g, '[REDACTED_OAUTH_TOKEN]')
    .slice(0, maxLen);
}
