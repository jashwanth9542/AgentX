/**
 * Shared server-side security helpers for Edge Functions (Phase 12–14).
 * Constant-time comparisons, secret redaction, and safe export sanitisation.
 */

const SENSITIVE_KEY_PATTERN =
  /(access_token|refresh_token|id_token|api_key|apikey|secret|password|private_key|encrypted_|token_iv|refresh_token_iv|code_verifier|mfa_secret|totp_secret|webhook_secret|encryption_key|authorization|cookie)/i;

const SECRET_VALUE_PATTERNS: ReadonlyArray<{ regex: RegExp; replacement: string }> = [
  { regex: /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, replacement: 'Bearer [REDACTED]' },
  { regex: /AIza[0-9A-Za-z\-_]{20,}/g, replacement: '[REDACTED_GOOGLE_KEY]' },
  { regex: /ya29\.[0-9A-Za-z\-_]+/g, replacement: '[REDACTED_OAUTH_TOKEN]' },
  { regex: /rzp_(test|live)_[A-Za-z0-9]{10,}/g, replacement: '[REDACTED_RAZORPAY_KEY]' },
  { regex: /sk-[A-Za-z0-9\-_]{16,}/g, replacement: '[REDACTED_API_KEY]' },
  { regex: /eyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/g, replacement: '[REDACTED_JWT]' },
];

export function timingSafeEqualString(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

export function redactSensitiveText(input: string): string {
  let out = input;
  for (const rule of SECRET_VALUE_PATTERNS) {
    out = out.replace(rule.regex, rule.replacement);
  }
  return out;
}

export function sanitizeForExport<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactSensitiveText(value) as T;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => sanitizeForExport(item)) as T;
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) continue;
    out[key] = sanitizeForExport(val);
  }
  return out as T;
}

export async function hmacSha256Hex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
