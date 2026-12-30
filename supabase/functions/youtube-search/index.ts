import { handleCorsPreflight } from '../_shared/cors.ts';
import { errorResponse, jsonResponse, readJsonWithLimit } from '../_shared/http.ts';
import { requireAuth } from '../_shared/auth.ts';
import { checkRateLimit } from '../_shared/rateLimit.ts';

interface SearchBody {
  query?: string;
  maxResults?: number;
  position?: number;
  order?: 'relevance' | 'date' | 'viewCount';
  relevanceLanguage?: 'en' | 'te' | 'hi';
}

interface CachedEntry {
  expiresAt: number;
  data: unknown;
}

const VALID_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const CACHE_TTL_MS = 5 * 60_000;
const MAX_CACHE_ENTRIES = 100;
const searchCache = new Map<string, CachedEntry>();

function buildFallbackSearchUrl(query: string, lang?: string): string {
  const url = new URL('https://www.youtube.com/results');
  const q = lang === 'te' ? `${query} Telugu` : lang === 'hi' ? `${query} Hindi` : query;
  url.searchParams.set('search_query', q);
  return url.toString();
}

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405, 'METHOD_NOT_ALLOWED');

  try {
    const user = await requireAuth(req);
    const allowed = await checkRateLimit('youtube-search', user.id, 15, 60);
    if (!allowed) {
      return errorResponse(req, 'YouTube search rate limit exceeded. Please wait a minute.', 429, 'RATE_LIMITED');
    }

    const body = await readJsonWithLimit<SearchBody>(req, 8_000);
    const query = (body.query ?? '').trim().slice(0, 200);
    if (!query) {
      return errorResponse(req, 'Search query is required.', 400, 'INVALID_QUERY');
    }

    const maxResults = Math.min(10, Math.max(1, Number(body.maxResults ?? 5) || 5));
    const position = Math.min(10, Math.max(1, Number(body.position ?? 1) || 1));
    const order =
      body.order === 'date' || body.order === 'viewCount' ? body.order : 'relevance';
    const relevanceLanguage =
      body.relevanceLanguage === 'en' || body.relevanceLanguage === 'te' || body.relevanceLanguage === 'hi'
        ? body.relevanceLanguage
        : undefined;

    const searchFallbackUrl = buildFallbackSearchUrl(query, relevanceLanguage);
    const apiKey = Deno.env.get('YOUTUBE_API_KEY');
    if (!apiKey) {
      return errorResponse(
        req,
        'YouTube Data API v3 is not configured on the server (YOUTUBE_API_KEY missing in Supabase Edge Function Secrets).',
        503,
        'YOUTUBE_API_KEY_NOT_CONFIGURED',
        { searchFallbackUrl },
      );
    }

    const cacheKey = JSON.stringify({
      q: query.toLowerCase(),
      maxResults,
      order,
      relevanceLanguage: relevanceLanguage ?? '',
    });
    const cached = searchCache.get(cacheKey);
    let videos: Array<{
      videoId: string;
      title: string;
      channelTitle: string;
      thumbnailUrl: string;
      publishedAt: string;
      watchUrl: string;
      position: number;
    }>;
    let fromCache = false;

    if (cached && cached.expiresAt > Date.now()) {
      videos = cached.data as typeof videos;
      fromCache = true;
    } else {
      const apiUrl = new URL('https://www.googleapis.com/youtube/v3/search');
      apiUrl.searchParams.set('part', 'snippet');
      apiUrl.searchParams.set('type', 'video');
      apiUrl.searchParams.set('q', query);
      apiUrl.searchParams.set('maxResults', String(maxResults));
      apiUrl.searchParams.set('order', order);
      apiUrl.searchParams.set('safeSearch', 'moderate');
      if (relevanceLanguage) {
        apiUrl.searchParams.set('relevanceLanguage', relevanceLanguage);
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12_000);
      let res: Response;
      try {
        res = await fetch(apiUrl.toString(), {
          method: 'GET',
          headers: {
            'x-goog-api-key': apiKey,
            Accept: 'application/json',
          },
          signal: controller.signal,
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return errorResponse(req, 'YouTube API request timed out.', 504, 'YOUTUBE_TIMEOUT', {
            searchFallbackUrl,
          });
        }
        return errorResponse(req, 'Network error contacting YouTube Data API.', 502, 'YOUTUBE_NETWORK_ERROR', {
          searchFallbackUrl,
        });
      } finally {
        clearTimeout(timer);
      }

      if (!res.ok) {
        if (res.status === 403) {
          return errorResponse(
            req,
            'YouTube Data API rejected the request (invalid key, disabled API, or daily quota exceeded).',
            429,
            'YOUTUBE_QUOTA_OR_AUTH',
            { searchFallbackUrl },
          );
        }
        if (res.status === 429) {
          return errorResponse(req, 'YouTube API quota exceeded.', 429, 'YOUTUBE_QUOTA_EXCEEDED', {
            searchFallbackUrl,
          });
        }
        return errorResponse(req, `YouTube API returned HTTP ${res.status}.`, 502, 'YOUTUBE_API_ERROR', {
          searchFallbackUrl,
        });
      }

      const payload = (await res.json()) as {
        items?: Array<{
          id?: { videoId?: string };
          snippet?: {
            title?: string;
            channelTitle?: string;
            publishedAt?: string;
            thumbnails?: {
              medium?: { url?: string };
              high?: { url?: string };
              default?: { url?: string };
            };
          };
        }>;
      };

      videos = (payload.items ?? [])
        .map((item, idx) => {
          const videoId = item.id?.videoId ?? '';
          if (!VALID_VIDEO_ID_RE.test(videoId)) return null;
          const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
          return {
            videoId,
            title: item.snippet?.title ?? 'Untitled video',
            channelTitle: item.snippet?.channelTitle ?? 'Unknown channel',
            thumbnailUrl:
              item.snippet?.thumbnails?.medium?.url ??
              item.snippet?.thumbnails?.high?.url ??
              item.snippet?.thumbnails?.default?.url ??
              '',
            publishedAt: item.snippet?.publishedAt ?? '',
            watchUrl,
            position: idx + 1,
          };
        })
        .filter((v): v is NonNullable<typeof v> => v !== null);

      if (searchCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = searchCache.keys().next().value;
        if (oldestKey) searchCache.delete(oldestKey);
      }
      searchCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: videos });
    }

    const selectedVideo = videos[position - 1] ?? null;
    const positionUnavailable = videos.length > 0 && selectedVideo === null;

    return jsonResponse(req, {
      query,
      order,
      relevanceLanguage: relevanceLanguage ?? null,
      requestedPosition: position,
      totalReturned: videos.length,
      positionUnavailable,
      selectedVideo,
      videos,
      searchFallbackUrl,
      cached: fromCache,
      rankingDisclaimer:
        'YouTube Data API v3 search rankings may differ from personalised YouTube website rankings.',
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return errorResponse(
      req,
      code === 'UNAUTHORIZED' ? 'Authentication required.' : 'YouTube search failed.',
      code === 'UNAUTHORIZED' ? 401 : 500,
      code,
    );
  }
});
