import { buildCorsHeaders } from './cors.ts';

export function jsonResponse(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export function errorResponse(
  req: Request,
  message: string,
  status = 400,
  code?: string,
  details?: Record<string, unknown>,
): Response {
  return jsonResponse(
    req,
    {
      error: message,
      code: code ?? 'BAD_REQUEST',
      ...(details ? { details } : {}),
    },
    status,
  );
}

export async function readJsonWithLimit<T>(req: Request, maxBytes = 100_000): Promise<T> {
  const contentLength = Number(req.headers.get('content-length') ?? '0');
  if (contentLength > maxBytes) {
    throw new Error('PAYLOAD_TOO_LARGE');
  }
  const text = await req.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    throw new Error('PAYLOAD_TOO_LARGE');
  }
  return JSON.parse(text) as T;
}
