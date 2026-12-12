import { z } from 'zod';
import { MAX_DISCOVERY, MIN_DISCOVERY, TIME_AFTER, objects, written, openAt } from './workshop';
import { intakeSchema, quizAnswerSchema, nextQuestionOutputSchema } from './schemas';
import { focusKind, focusGap, hasEvidence } from './focus';
import { questionDimensions, isSingleLineAnswer } from './quiz';
import { goalLabel, validGoal, type Goal } from './goal';
import { normalizeResourceQuery } from './resources';

const text = (n: number) => z.string().trim().min(1).max(n);
const reaction = text(220);
export const visionSchema = z
  .object({
    title: text(72),
    kind: z.enum(['series', 'practice', 'milestone', 'single']),
    prerequisite: z.enum(['resources', 'setting', 'none']),
  })
  .strict();
export const visionOffer = z
  .object({
    reaction,
    question: text(120),
    visions: z.array(visionSchema).length(3),
  })
  .strict();

const unitEstimate = z.number().min(0.001).max(1000000);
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
    .object({
      kind: z.literal('total'),
      unit: text(46),
      count: z.number().int().min(1).max(1000000),
      minutesPerUnit: unitEstimate.optional(),
    })
    .strict(),
  z.object({ kind: z.literal('once'), finish: text(46) }).strict(),
]);
export const goalOffer = z
  .object({
    reaction,
    question: text(140),
    targets: z.array(goalSchema).min(3).max(4),
  })
  .strict();

// Require an effort estimate for every newly generated cumulative option.
// Keep the older request schema compatible with plans stored before this field.
export const estimatedTotal = goalSchema.options[1].extend({ minutesPerUnit: unitEstimate });
export const targetOptions = z.union([goalSchema.options[0], estimatedTotal, goalSchema.options[2]]);
export const newGoalOffer = goalOffer.extend({ targets: z.array(targetOptions).min(3).max(4) });

function selectedGoal(body: {
  vision?: z.infer<typeof visionSchema>;
  goal?: Goal;
  minutesPerWeek?: number;
  answers: { dimension?: string; answer: string }[];
}) {
  const { goal, vision } = body;
  if (
    vision &&
    !body.answers.some((a) => a.dimension === 'vision' && a.answer === vision.title && !('source' in a))
  )
    return false;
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
const quote = text(90).nullable();
export const focusSchema = z
  .object({
    kind: z.enum(['activity', 'skill', 'work_skill']),
    subject: quote,
    role: quote,
    application: quote,
    reason: quote,
  })
  .strict();
const workshopAnswer = z.union([
  quizAnswerSchema.options[0],
  quizAnswerSchema.options[1].extend({
    answer: text(240).refine(isSingleLineAnswer),
  }),
]);
const base = {
  guided: z.literal(true).optional(),
  focus: focusSchema.optional(),
  vision: visionSchema.optional(),
  goal: goalSchema.optional(),
  workshop: z.literal(true),
  requestId: z.uuid(),
  answers: z.array(workshopAnswer).min(1).max(MAX_DISCOVERY),
};
function validConversation(body: {
  answers: z.infer<typeof workshopAnswer>[];
  guided?: true;
  focus?: z.infer<typeof focusSchema>;
  vision?: unknown;
}) {
  const { answers, guided, focus } = body;
  if (
    !answers.every(
      (t, i) => !('source' in t) || (guided ? openAt(answers, i) : written(i) && t.answer.length >= 3),
    )
  )
    return false;
  if (!guided) return !focus;
  const at = answers.findIndex((a) => a.dimension === 'vision');
  const before = at < 0 ? answers : answers.slice(0, at);
  if (
    focus &&
    ![focus.subject, focus.role, focus.application, focus.reason].every(
      (v) => v === null || hasEvidence(before, v),
    )
  )
    return false;
  if (at < 0) return !body.vision;
  return !!body.vision && !!focus && focus.kind === focusKind(before, focus.kind) && !focusGap(focus, before);
}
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
    ambitionFirst: z.literal(true).optional(),
    minutesPerWeek: intakeSchema.shape.minutesPerWeek.optional(),
  })
  .strict()
  .refine(validConversation)
  .refine(selectedGoal)
  .refine(
    (q) =>
      !!q.minutesPerWeek ||
      (q.ambitionFirst
        ? !q.answers.some((t) => t.dimension === 'vision') && q.answers.length < MAX_DISCOVERY - 1
        : q.answers.length < TIME_AFTER),
  )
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
  .refine(validConversation)
  .refine(selectedGoal)
  .refine(
    (q) =>
      !q.revision?.goal ||
      (q.goal?.kind === q.revision.goal.kind && validGoal(q.revision.goal, q.minutesPerWeek)),
  )
  .refine((q) => q.answers.length >= MIN_DISCOVERY && (!q.guided || (!!q.goal && !!q.vision && !!q.focus)))
  .transform(withSelectedGoal);
export const nextDiscovery = z
  .object({
    learned: citations,
    irrelevant: z.array(z.enum(['access', 'context', 'taste'])).max(3),
    unresolved: text(110).nullable(),
    reaction,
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
export const exploration = z
  .object({
    focus: focusSchema,
    learned: citations,
    next: z.union([
      nextDiscovery
        .pick({
          question: true,
          options: true,
          reaction: true,
          decision: true,
          prop: true,
          art: true,
          hatIdea: true,
          style: true,
        })
        .extend({
          dimension: z.enum(['outcome', 'role', 'skill', 'application', 'enjoyment', 'personal_value']),
        }),
      visionOffer.extend({ dimension: z.literal('vision') }),
    ]),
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
