export type ResourceBrief = {
  title: string;
  purpose: string;
  query: string;
  scope: 'nearby' | 'anywhere';
  actionIndex?: number;
};

export type ResourceResult = { title: string; sourceUrl: string; sourceNote?: string };

export const MAX_RESOURCE_QUERY_LENGTH = 160;
export const MAX_RESOURCE_AREA_LENGTH = 72;

export function normalizeResourceQuery(value: string): string | null {
  if (value.length > MAX_RESOURCE_QUERY_LENGTH || /[\p{Cc}\p{Cs}\u2028\u2029]/u.test(value)) return null;
  const query = value.trim().replace(/\s+/g, ' ');
  if (query.length < 3 || !/[\p{L}\p{N}]/u.test(query) || /https?:\/\/|@[\p{L}\p{N}]/iu.test(query)) return null;
  return query;
}

export function normalizeResourceArea(value: string): string | null {
  if (value.length > MAX_RESOURCE_AREA_LENGTH || /[\r\n]/.test(value)) return null;
  const area = value.trim().replace(/\s+/g, ' ');
  if (!/\p{L}/u.test(area) || !/^[\p{L}\p{M}\p{N} .,'’‘()&\-،]+$/u.test(area) || /^\p{N}+\s/u.test(area)) return null;
  return area;
}

export function safeResourceUrl(value: string): string | null {
  if (value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !/\.[a-z]{2,}$/i.test(url.hostname)
      || /\.(?:localhost|local|test|internal|onion|arpa)$/i.test(url.hostname)) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function resourceSearchUrl(scope: ResourceBrief['scope'], query: string, area: string | null) {
  if (scope === 'nearby') {
    const params = new URLSearchParams({ api: '1', query: query + (area ? ' in ' + area : ' near me') });
    return 'https://www.google.com/maps/search/?' + params.toString();
  }
  return 'https://www.google.com/search?' + new URLSearchParams({ q: query }).toString();
}
