import { z } from 'zod';
import { MAX_DISCOVERY, MIN_DISCOVERY, TIME_AFTER, objects, written } from './workshop';
import { intakeSchema, quizAnswerSchema, nextQuestionOutputSchema } from './schemas';
import { questionDimensions } from './quiz';
import { normalizeResourceQuery } from './resources';

const text = (n: number) => z.string().trim().min(1).max(n);
const base = {
  workshop: z.literal(true),
  requestId: z.uuid(),
  answers: z
    .array(quizAnswerSchema)
    .min(1)
    .max(MAX_DISCOVERY)
    .refine((a) => a.every((t, i) => !('source' in t) || written(i))),
};
export const workshopQuestion = z
  .object({ ...base, minutesPerWeek: intakeSchema.shape.minutesPerWeek.optional() })
  .strict()
  .refine((q) => q.answers.length < TIME_AFTER || !!q.minutesPerWeek);
export const workshopPlan = z
  .object({
    ...base,
    minutesPerWeek: intakeSchema.shape.minutesPerWeek,
    startDate: intakeSchema.shape.startDate,
    resourceHint: text(160)
      .refine((q) => !!normalizeResourceQuery(q))
      .optional(),
    revision: z
      .object({
        intent: z.enum(['idea', 'easier', 'bigger', 'first']),
        title: text(90),
        resolution: text(450),
        start: text(510),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((q) => q.answers.length >= MIN_DISCOVERY);
export const factors = [
  'aim',
  'taste',
  'motivation',
  'scope',
  'experience',
  'access',
  'context',
  'friction',
  'rhythm',
  'success',
] as const;
export const nextDiscovery = z
  .object({
    learned: z
      .array(
        z
          .object({ factor: z.enum(factors), turn: z.number().int().min(1).max(MAX_DISCOVERY), quote: text(90) })
          .strict(),
      )
      .max(10),
    irrelevant: z.array(z.enum(['access', 'context', 'taste'])).max(3),
    unresolved: text(110).nullable(),
    reaction: text(110),
    prop: z.enum(objects),
    art: z.array(z.enum(objects)).max(4),
    hatIdea: text(70).nullable(),
    style: z.enum(['matchup', 'moment', 'choice']),
    dimension: z.enum(questionDimensions),
    decision: text(130),
    ...nextQuestionOutputSchema.shape,
    resource: z
      .object({
        title: text(70),
        purpose: text(165),
        query: text(160).refine((q) => !!normalizeResourceQuery(q)),
        scope: z.enum(['anywhere', 'nearby']),
      })
      .strict()
      .nullable(),
  })
  .strict();
export const adjustRequest = z
  .object({
    requestId: z.uuid(),
    resolution: text(450),
    action: text(510),
    fallback: text(400),
    obstacle: z.enum(['time', 'access', 'enjoyment', 'difficulty']),
    minutesPerWeek: intakeSchema.shape.minutesPerWeek,
  })
  .strict();
export const adjustment = z.object({ suggestion: text(260) }).strict();
