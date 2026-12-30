import type { SearchLaunchResult, SearchProvider } from '../types/commands';

const SEARCH_HOSTS: Record<SearchProvider, string> = {
  google: 'https://www.google.com',
  google_news: 'https://news.google.com',
  youtube: 'https://www.youtube.com',
  google_maps: 'https://www.google.com',
  wikipedia: 'https://en.wikipedia.org',
  bing: 'https://www.bing.com',
};

export function buildSearchUrl(
  provider: SearchProvider,
  rawQuery: string
): { label: string; query: string; url: string } {
  const query = rawQuery.trim().replace(/\s+/g, ' ');
  const encoded = encodeURIComponent(query);

  switch (provider) {
    case 'google_news':
      return {
        label: `Google News: "${query}"`,
        query,
        url: `https://news.google.com/search?q=${encoded}`,
      };
    case 'youtube':
      return {
        label: `YouTube Search: "${query}"`,
        query,
        url: `https://www.youtube.com/results?search_query=${encoded}`,
      };
    case 'google_maps':
      return {
        label: `Google Maps: "${query}"`,
        query,
        url: `https://www.google.com/maps/search/?api=1&query=${encoded}`,
      };
    case 'wikipedia':
      return {
        label: `Wikipedia: "${query}"`,
        query,
        url: `https://en.wikipedia.org/wiki/Special:Search?search=${encoded}`,
      };
    case 'bing':
      return {
        label: `Bing Search: "${query}"`,
        query,
        url: `https://www.bing.com/search?q=${encoded}`,
      };
    case 'google':
    default:
      return {
        label: `Google Search: "${query}"`,
        query,
        url: `https://www.google.com/search?q=${encoded}`,
      };
  }
}

export function launchWebSearch(
  provider: SearchProvider,
  rawQuery: string
): SearchLaunchResult {
  const { label, query, url } = buildSearchUrl(provider, rawQuery);

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.origin !== SEARCH_HOSTS[provider]) {
      return {
        provider,
        label,
        query,
        url: SEARCH_HOSTS[provider],
        confirmed: false,
        popupBlocked: true,
      };
    }

    const opened = window.open(url, '_blank');
    if (opened) {
      try {
        opened.opener = null;
      } catch {
        // Ignore cross-origin opener assignment restrictions
      }
      return {
        provider,
        label,
        query,
        url,
        confirmed: true,
        popupBlocked: false,
      };
    }

    return {
      provider,
      label,
      query,
      url,
      confirmed: false,
      popupBlocked: true,
    };
  } catch {
    return {
      provider,
      label,
      query,
      url,
      confirmed: false,
      popupBlocked: true,
    };
  }
}
