import { z } from 'zod';
import { discover } from '@/lib/server/workshop';
import { workshopQuestion } from '@/lib/workshop-schema';
import { nextQuestionRequestSchema } from '@/lib/schemas';
import { discoverNextQuestion, makeNextQuestion } from '@/lib/server/ai';
import { apiError, checkOrigin, createContext, json, readJson, type RequestContext } from '@/lib/server/http';

export const runtime = 'nodejs';
export const maxDuration = 30;

export async function POST(request: Request) {
  let context: RequestContext | undefined;
  let requestKey: string | undefined;
  try {
    checkOrigin(request);
    const body = await readJson(request, z.union([workshopQuestion, nextQuestionRequestSchema]), 49152);
    context = createContext(request);
    const key = context.hash(`request:${body.requestId}`);
    context.store.beginRequest(key, 'followups', context);
    requestKey = key;
    const result =
      'workshop' in body
        ? await discover(body, context.store)
        : body.adaptive
          ? await discoverNextQuestion(body.answers, context.store)
          : { question: await makeNextQuestion(body.answers, context.store) };
    context.store.finishRequest(requestKey, 'completed');
    return json(result, 200, context);
  } catch (error) {
    if (context && requestKey) {
      try {
        context.store.finishRequest(requestKey, 'failed');
      } catch {
        /* Fail closed without logging personal data. */
      }
    }
    return apiError(error, context);
  }
}
