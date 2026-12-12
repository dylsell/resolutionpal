import { apiError, checkOrigin, createContext, json, readJson, type RequestContext } from '@/lib/server/http';
import { adjustRequest } from '@/lib/workshop-schema';
import { coach } from '@/lib/server/workshop';

export const runtime = 'nodejs';
export const maxDuration = 20;

export async function POST(request: Request) {
  let context: RequestContext | undefined;
  let pending: string | undefined;
  try {
    checkOrigin(request);
    const body = await readJson(request, adjustRequest, 6144);
    context = createContext(request);
    const key = context.hash('request:' + body.requestId);
    context.store.beginRequest(key, 'adjustment', context);
    pending = key;
    const result = await coach(body, context.store);
    context.store.finishRequest(key, 'completed');
    return json(result, 200, context);
  } catch (err) {
    if (context && pending) {
      try {
        context.store.finishRequest(pending, 'failed');
      } catch {
        /* Preserve the original error. */
      }
    }
    return apiError(err, context);
  }
}
