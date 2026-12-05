import { z } from 'zod';
import { MAX_RESOURCE_AREA_LENGTH, MAX_RESOURCE_QUERY_LENGTH, normalizeResourceArea, normalizeResourceQuery } from '@/lib/resources';
import { apiError, checkOrigin, createContext, json, readJson, type RequestContext } from '@/lib/server/http';
import { findResources } from '@/lib/server/sourced-search';

export const runtime = 'nodejs';
export const maxDuration = 25;

const requestSchema = z.object({
  query: z.string().max(MAX_RESOURCE_QUERY_LENGTH).transform((value, context) => {
    const query = normalizeResourceQuery(value);
    if (query !== null) return query;
    context.addIssue({ code: 'custom', message: 'Use a short public search phrase.' });
    return z.NEVER;
  }),
  area: z.string().max(MAX_RESOURCE_AREA_LENGTH).transform((value, context) => {
    const area = normalizeResourceArea(value);
    if (area !== null) return area;
    context.addIssue({ code: 'custom', message: 'Use a city or neighborhood.' });
    return z.NEVER;
  }).optional(),
  requestId: z.uuid(),
}).strict();

export async function POST(request: Request) {
  let context: RequestContext | undefined;
  let requestKey: string | undefined;
  try {
    checkOrigin(request);
    const { query, area, requestId } = await readJson(request, requestSchema, 1024);
    context = createContext(request);
    const key = context.hash(`request:${requestId}`);
    context.store.beginRequest(key, 'resource_lookup', context);
    requestKey = key;
    const resources = await findResources({ query, area }, context.store, request.signal);
    context.store.finishRequest(requestKey, 'completed');
    return json({ resources }, 200, context);
  } catch (error) {
    if (context && requestKey) {
      try { context.store.finishRequest(requestKey, 'failed'); }
      catch { /* Keep request handling free of personal input. */ }
    }
    return apiError(error, context);
  }
}
