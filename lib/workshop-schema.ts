import { z } from 'zod';
import { MAX_DISCOVERY, MIN_DISCOVERY, TIME_AFTER, objects, written } from './workshop';
import { intakeSchema, quizAnswerSchema, nextQuestionOutputSchema } from './schemas';
import { questionDimensions } from './quiz';
import { goalLabel, validGoal, type Goal } from './goal';
import { normalizeResourceQuery } from './resources';

const text = (n: number) => z.string().trim().min(1).max(n);
export const goalSchema = z.union([
  z
    .object({
      kind: z.literal('weeks'),
      activity: text(46),
      minutes: z.number().int().min(1).max(1440),
      sessions: z.number().int().min(1).max(7),
      count: z.number().int().min(1).max(52),
    })
    .strict(),
  z
    .object({ kind: z.literal('total'), unit: text(46), count: z.number().int().min(1).max(1000000) })
    .strict(),
  z.object({ kind: z.literal('once'), finish: text(46) }).strict(),
]);
export const goalOffer = z
  .object({
    reaction: text(110),
    question: text(140),
    targets: z.array(goalSchema).min(3).max(4),
  })
  .strict();

function selectedGoal(body: {
  goal?: Goal;
  minutesPerWeek?: number;
  answers: { dimension?: string; answer: string }[];
}) {
  const { goal } = body;
  return (
    !goal ||
    (validGoal(goal, body.minutesPerWeek ?? 0) &&
      body.answers.some((a) => a.dimension === 'horizon' && a.answer === goalLabel(goal) && !('source' in a)))
  );
}
// A tab left open during rollout posts only the selected answer text.
// Decode only our exact canonical labels, so it never gets a second target.
function withSelectedGoal<T extends Parameters<typeof selectedGoal>[0]>(body: T): T {
  if (body.goal || !body.minutesPerWeek) return body;
  const turn = body.answers.findLast((a) => a.dimension === 'horizon');
  if (!turn || 'source' in turn) return body;
  const label = turn.answer;
  const weekly = label.match(/^(.+) · (\d+) min, (\d+) days?\/week for (\d+) weeks$/);
  const total = label.match(/^(\d+) (.+) in 12 months$/);
  const once = label.match(/^Just this finish · (.+)$/);
  const goal: Goal | undefined = weekly
    ? {
        kind: 'weeks',
        activity: weekly[1],
        minutes: Number(weekly[2]),
        sessions: Number(weekly[3]),
        count: Number(weekly[4]),
      }
    : total
      ? { kind: 'total', unit: total[2], count: Number(total[1]) }
      : once
        ? { kind: 'once', finish: once[1] }
        : undefined;
  return goal && validGoal(goal, body.minutesPerWeek) && label === goalLabel(goal) ? { ...body, goal } : body;
}
const base = {
  goal: goalSchema.optional(),
  workshop: z.literal(true),
  requestId: z.uuid(),
  answers: z
    .array(quizAnswerSchema)
    .min(1)
    .max(MAX_DISCOVERY)
    .refine((a) => a.every((t, i) => !('source' in t) || written(i))),
};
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
const citations = z
  .array(
    z
      .object({
        factor: z.enum(factors),
        turn: z.number().int().min(1).max(MAX_DISCOVERY),
        quote: text(90),
      })
      .strict(),
  )
  .max(10);
export type Citation = z.infer<typeof citations>[number];

export const workshopQuestion = z
  .object({
    ...base,
    facts: citations.optional(),
    minutesPerWeek: intakeSchema.shape.minutesPerWeek.optional(),
  })
  .strict()
  .refine(selectedGoal)
  .refine((q) => q.answers.length < TIME_AFTER || !!q.minutesPerWeek)
  .transform(withSelectedGoal);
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
        goal: goalSchema.optional(),
        intent: z.enum(['idea', 'easier', 'bigger', 'first']),
        title: text(90),
        resolution: text(450),
        start: text(510),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(selectedGoal)
  .refine(
    (q) =>
      !q.revision?.goal ||
      (q.goal?.kind === q.revision.goal.kind && validGoal(q.revision.goal, q.minutesPerWeek)),
  )
  .refine((q) => q.answers.length >= MIN_DISCOVERY)
  .transform(withSelectedGoal);
export const nextDiscovery = z
  .object({
    learned: citations,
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
