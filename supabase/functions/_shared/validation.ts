const BLOCKED_SCHEMES = new Set(['javascript:', 'data:', 'vbscript:', 'file:', 'ftp:', 'blob:']);
const PRIVATE_HOST_RE = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^\[?::1\]?$/,
  /^\[?::ffff:/i,
  /^\[?f[cd][0-9a-f]{2}:/i,
  /^\[?fe80:/i,
  /\.local$/i,
  /\.internal$/i,
];

export function isSafePublicUrl(raw: string): { ok: boolean; url?: string; domain?: string; reason?: string } {
  const trimmed = raw.trim();
  const scheme = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*:)/)?.[1]?.toLowerCase();
  if (scheme && BLOCKED_SCHEMES.has(scheme)) {
    return { ok: false, reason: `Blocked scheme: ${scheme}` };
  }
  try {
    const parsed = new URL(scheme ? trimmed : `https://${trimmed}`);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, reason: 'Only http/https URLs allowed.' };
    }
    if (parsed.username || parsed.password) {
      return { ok: false, reason: 'Embedded credentials are blocked.' };
    }
    if (PRIVATE_HOST_RE.some((re) => re.test(parsed.hostname))) {
      return { ok: false, reason: 'Private/local host blocked.' };
    }
    return { ok: true, url: parsed.toString(), domain: parsed.hostname };
  } catch {
    return { ok: false, reason: 'Invalid URL.' };
  }
}

export function sanitizeForLog(value: string, maxLen = 400): string {
  return value
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/AIzaSy[A-Za-z0-9_-]+/g, '[REDACTED_KEY]')
    .slice(0, maxLen);
}
