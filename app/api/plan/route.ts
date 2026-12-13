import { z } from 'zod';
import { pitch } from '@/lib/server/workshop';
import { workshopPlan } from '@/lib/workshop-schema';
import { planRequestSchema } from '@/lib/schemas';
import { makePlan, makePlanResult } from '@/lib/server/ai';
import { apiError, checkOrigin, createContext, json, readJson, type RequestContext } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: Request) {
  let context: RequestContext | undefined;
  let requestKey: string | undefined;
  try {
    checkOrigin(request);
    const body = await readJson(request, z.union([workshopPlan, planRequestSchema]), 49152);
    context = createContext(request);
    const key = context.hash(`request:${body.requestId}`);
    context.store.beginRequest(key, 'plan', context);
    requestKey = key;
    let result;
    if ('workshop' in body) {
      result = await pitch(body, context.store);
    } else if ('intake' in body) {
      const input = { intake: body.intake, followups: body.followups };
      result = { plan: await makePlan(input, context.store) };
    } else {
      const input = { answers: body.answers, minutesPerWeek: body.minutesPerWeek, startDate: body.startDate };
      result =
        body.clarify || body.adaptive
          ? await makePlanResult(
              input,
              context.store,
              body.clarification,
              body.adaptive
                ? {
                    adaptive: true,
                    preview: body.preview,
                  }
                : undefined,
            )
          : { plan: await makePlan(input, context.store) };
    }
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
