const DEFAULT_LOCAL_ORIGINS = [
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

function normalizeOrigin(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function isOriginAllowed(origin: string): boolean {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  const configuredList = [
    ...(Deno.env.get('ALLOWED_ORIGINS') ?? '').split(','),
    ...(Deno.env.get('APP_ORIGIN') ?? '').split(','),
  ]
    .map(normalizeOrigin)
    .filter(Boolean);
  return new Set([...DEFAULT_LOCAL_ORIGINS, ...configuredList]).has(normalized);
}

export function buildCorsHeaders(req: Request): HeadersInit {
  const origin = normalizeOrigin(req.headers.get('origin') ?? '');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, x-correlation-id, x-request-id',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Expose-Headers': 'x-correlation-id',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };

  // Only emit Access-Control-Allow-Origin for explicitly allowlisted origins.
  if (origin && isOriginAllowed(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }

  return headers;
}

export function handleCorsPreflight(req: Request): Response | null {
  if (req.method === 'OPTIONS') {
    const origin = normalizeOrigin(req.headers.get('origin') ?? '');
    if (origin && !isOriginAllowed(origin)) {
      return new Response(null, { status: 403, headers: { Vary: 'Origin' } });
    }
    return new Response(null, { status: 204, headers: buildCorsHeaders(req) });
  }
  return null;
}
