import { z } from 'zod';
import { funnelEvents } from './types';
import { MAX_RESOURCE_QUERY_LENGTH, normalizeResourceQuery } from './resources';
import {
  ADAPTIVE_MIN_ANSWERS, allowsWrittenAnswer, isDiscoveryLookupTitle, isSingleLineAnswer, questionDimensions, type QuestionDimension, LEGACY_QUIZ_CONVERSATION_LENGTH, QUIZ_CONVERSATION_LENGTH,
  WRITTEN_ANSWER_LIMIT, WRITTEN_ANSWER_MIN_LENGTH,
} from './quiz';

const text = (max: number) => z.string().trim().min(1).max(max);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value && value >= '2020-01-01' && value <= '2100-12-31';
}, 'Choose a valid start date.');

export const intakeSchema = z.object({
  goal: text(500), motivation: text(1000), success: text(800),
  baseline: text(800), obstacle: text(800),
  minutesPerWeek: z.number().int().min(5).max(10080), startDate: date,
}).strict();

export const followupQuestionSchema = z.object({
  id: z.enum(['q1', 'q2']), question: text(350), options: z.array(text(100)).min(2).max(4),
}).strict();
export const followupOutputSchema = z.object({ questions: z.array(followupQuestionSchema).length(2) }).strict();
export const followupRequestSchema = z.object({ intake: intakeSchema, requestId: z.uuid() }).strict();

const questionContext = {
  question: text(180), dimension: z.enum(questionDimensions).optional(), decision: text(180).optional(),
};
export const quizAnswerSchema = z.union([
  z.object({ ...questionContext, answer: text(100) }).strict(),
  z.object({
    ...questionContext,
    answer: z.string().trim().min(WRITTEN_ANSWER_MIN_LENGTH).max(WRITTEN_ANSWER_LIMIT)
      .refine(isSingleLineAnswer, 'Keep your answer on one line.'),
    source: z.literal('written'),
  }).strict(),
]);
export type QuizAnswer = z.infer<typeof quizAnswerSchema>;

function validAnswerModes(answers: QuizAnswer[]) {
  return answers.every((turn, index) => !('source' in turn) || allowsWrittenAnswer(index));
}
export const nextQuestionRequestSchema = z.object({
  answers: z.array(quizAnswerSchema).min(1).max(QUIZ_CONVERSATION_LENGTH - 1)
    .refine(validAnswerModes, 'This question uses a listed choice.'),
  adaptive: z.literal(true).optional(),
  requestId: z.uuid(),
}).strict();
export const QUIZ_OPTION_LIMIT = 72;
export const nextQuestionOutputSchema = z.object({
  question: text(150),
  options: z.array(text(QUIZ_OPTION_LIMIT)).min(3).max(4),
}).strict();

export function nextQuestionModelSchema(available: QuestionDimension[]) {
  return z.object({
    targetEvidence: text(160).nullable(),
    appeal: z.enum(['unknown', 'known', 'not_relevant']),
    appealEvidence: text(160).nullable(),
    scopeNeedsChoice: z.boolean(),
    starterAccess: z.enum(['unknown', 'need_to_find', 'available', 'not_needed']),
    dimension: z.enum(available), decision: text(180), ...nextQuestionOutputSchema.shape,
  }).strict();
}

const discoveryPreviewFields = z.object({
  direction: text(120),
  firstMove: text(170),
  reason: text(150),
}).strict();
const previewStartSchema = z.enum(['practice', 'lookup']);
const discoveryPreviewSchema = discoveryPreviewFields.extend({
  startWith: previewStartSchema.optional(),
  lookupTitle: text(MAX_RESOURCE_QUERY_LENGTH).optional(),
}).refine(({ firstMove, startWith, lookupTitle }) =>
  lookupTitle === undefined || (startWith !== 'practice' && isDiscoveryLookupTitle(lookupTitle, firstMove)),
  'The lookup title must appear in the first move, which must involve finding the resource.');

export function adaptiveNextQuestionModelSchema(available: QuestionDimension[]) {
  return nextQuestionModelSchema(available).extend({
    preview: discoveryPreviewFields.extend({
      directionEvidence: text(160),
      fitEvidence: text(160),
      startWith: previewStartSchema,
      lookupTitle: text(MAX_RESOURCE_QUERY_LENGTH).nullable(),
    }).nullable(),
  });
}

const legacyPlanRequestSchema = z.object({
  intake: intakeSchema,
  followups: z.array(z.object({ id: z.enum(['q1', 'q2']), question: text(350), answer: text(1000) }).strict()).length(2)
    .refine((answers) => new Set(answers.map((answer) => answer.id)).size === 2, 'Answer both questions.'),
  requestId: z.uuid(),
}).strict();
const quizPlanRequestSchema = z.object({
  answers: z.array(quizAnswerSchema).min(ADAPTIVE_MIN_ANSWERS).max(QUIZ_CONVERSATION_LENGTH)
    .refine(validAnswerModes, 'This question uses a listed choice.'),
  adaptive: z.literal(true).optional(),
  preview: discoveryPreviewSchema.optional(),
  minutesPerWeek: intakeSchema.shape.minutesPerWeek,
  startDate: date,
  clarify: z.literal(true).optional(),
  clarification: z.object({
    question: text(150),
    answer: text(QUIZ_OPTION_LIMIT),
  }).strict().optional(),
  requestId: z.uuid(),
}).strict()
  // Open tabs from earlier releases can still finish their original quiz.
  .refine(body => body.adaptive || body.answers.length === QUIZ_CONVERSATION_LENGTH ||
    body.answers.length === LEGACY_QUIZ_CONVERSATION_LENGTH, 'Finish the quiz before making a plan.')
  .refine(body => body.adaptive || !body.preview, 'A preview requires the adaptive interview.')
  .refine(body => body.clarify || !body.clarification, 'Complete the project choice before making a plan.');
export const planRequestSchema = z.union([quizPlanRequestSchema, legacyPlanRequestSchema]);
export type QuizPlanInput = Omit<z.infer<typeof quizPlanRequestSchema>, 'requestId' | 'clarify' | 'clarification' | 'adaptive' | 'preview'>;

const routineActionSchema = z.object({
  action: text(180), frequency: text(100), minutesPerWeek: z.number().int().min(1).max(10080),
}).strict();

const planBaseSchema = z.object({
  title: text(90), resolution: text(450), why: text(400), successMeasure: text(400),
  firstWeek: z.array(z.object({
    kind: z.enum(['acquire', 'prepare', 'practice']),
    title: text(90), detail: text(400), minutes: z.number().int().min(1).max(10080),
  }).strict()).min(1).max(3),
  weeklyRoutine: z.array(routineActionSchema).min(1).max(5),
  minimumVersion: text(400), obstaclePlan: text(450),
  milestones: z.array(z.object({ day: z.union([z.literal(30), z.literal(60), z.literal(90)]), title: text(90), detail: text(400) }).strict()).length(3),
  resourceBrief: z.object({
    title: text(70), purpose: text(200), query: text(MAX_RESOURCE_QUERY_LENGTH).refine(query => normalizeResourceQuery(query) !== null),
    scope: z.enum(['nearby', 'anywhere']), actionIndex: z.number().int().min(0).max(2),
  }).strict().nullable(),
  maintenance: z.object({ checkIn: text(240), adjust: text(280) }).strict(),
  reflection: text(350), encouragement: text(250),
}).strict();

export const planSchema = planBaseSchema.extend({
  practiceGuide: z.array(z.object({ title: text(80), detail: text(320) }).strict()).length(2),
});

const { title, resolution, why, successMeasure, firstWeek, ...followThrough } = planBaseSchema.shape;
const coachedPlanSchema = z.object({
  yearPath: z.object({
    stages: z.array(z.object({
      throughMonth: z.number().int().min(1).max(12),
      title: text(70), detail: text(210), check: text(150),
    }).strict()).min(2).max(12),
  }).strict().nullable(),
  title, resolution, why, successMeasure, firstWeek,
  firstSession: z.object({
    steps: z.array(text(180)).min(2).max(3),
    finishAfterMinutes: z.number().int().min(1).max(10080).nullable(),
    doneWhen: text(180),
    adjustIf: z.object({ signal: text(140), change: text(180) }).strict(),
  }).strict(),
  ...followThrough,
  weeklyRoutine: z.array(routineActionSchema.extend({
    sessionsPerWeek: z.number().int().min(1).max(10080),
    minutesPerSession: z.number().int().min(1).max(10080),
  })).min(1).max(5),
}).strict();

export const planResultModelSchema = z.object({
  scope: z.enum(['year', 'one_off']),
  scopeEvidence: text(160).nullable(),
  starterAccess: z.enum(['need_to_find', 'available', 'not_needed']),
  resourceEvidence: text(160).nullable(),
  clarification: nextQuestionOutputSchema.nullable(),
  plan: coachedPlanSchema.nullable(),
}).strict();

export const annualPlanResultModelSchema = planResultModelSchema.extend({
  scope: z.literal('year'),
  scopeEvidence: z.null(),
  plan: coachedPlanSchema.extend({ yearPath: coachedPlanSchema.shape.yearPath.unwrap() }).nullable(),
});

const activeYearPathSchema = coachedPlanSchema.shape.yearPath.unwrap().extend({
  stages: z.array(coachedPlanSchema.shape.yearPath.unwrap().shape.stages.element.extend({
    nextAttempt: text(150), adjustment: text(150),
  })).min(2).max(12),
});

const adaptivePlanSchema = coachedPlanSchema.omit({ milestones: true, maintenance: true }).extend({
  yearPath: activeYearPathSchema.nullable(),
});

export const adaptivePlanResultModelSchema = planResultModelSchema.extend({
  yearKind: z.enum(['project_series', 'practice', 'milestone']).nullable(),
  plan: adaptivePlanSchema.nullable(),
});

export const adaptiveAnnualPlanResultModelSchema = adaptivePlanResultModelSchema.extend({
  scope: z.literal('year'),
  scopeEvidence: z.null(),
  plan: adaptivePlanSchema.extend({ yearPath: activeYearPathSchema }).nullable(),
});

export const campaignSchema = z.enum(['linkedin-launch', 'personal-site', 'direct']);
export const eventSchema = z.object({
  event: z.enum(funnelEvents),
  campaign: campaignSchema.optional(),
}).strict();

export function validatePlan(value: unknown, minutesPerWeek: number) {
  return validatePlanActions(planSchema.parse(value), minutesPerWeek);
}

export function validateCoachedPlan(value: unknown, minutesPerWeek: number, adaptive?: true) {
  const generated = (adaptive ? adaptivePlanSchema : coachedPlanSchema).parse(value);
  const weeklyRoutine = generated.weeklyRoutine.map(action => ({
    ...action, minutesPerWeek: action.sessionsPerWeek * action.minutesPerSession,
  }));
  const plan = validatePlanActions({ ...generated, weeklyRoutine }, minutesPerWeek);
  const stages = plan.yearPath?.stages;
  if (stages && (stages[stages.length - 1].throughMonth !== 12
      || stages.some((stage, index) => index > 0 && stage.throughMonth <= stages[index - 1].throughMonth))) {
    throw new Error('Invalid year path');
  }
  const { steps, finishAfterMinutes, adjustIf } = plan.firstSession;
  let { doneWhen } = plan.firstSession;
  if (finishAfterMinutes !== null) {
    const practice = plan.firstWeek.find(action => action.kind === 'practice');
    if (!practice || finishAfterMinutes > practice.minutes) throw new Error('Invalid first session');
    const unit = finishAfterMinutes === 1 ? 'minute' : 'minutes';
    doneWhen = `You’ve spent ${finishAfterMinutes} ${unit} doing the activity.`;
  }
  const coachingLines = [...steps, doneWhen, adjustIf.signal, adjustIf.change].map(line =>
    line.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ') ?? ''
  );
  if (coachingLines.includes('') || new Set(coachingLines).size !== coachingLines.length) {
    throw new Error('Invalid first session');
  }
  return {
    ...plan,
    milestones: 'milestones' in generated ? generated.milestones : [],
    firstSession: { ...plan.firstSession, doneWhen },
  };
}

type PlanActions = Pick<z.infer<typeof planBaseSchema>, 'firstWeek' | 'weeklyRoutine' | 'resourceBrief'> &
  Partial<Pick<z.infer<typeof planBaseSchema>, 'milestones'>>;

function validatePlanActions<T extends PlanActions>(plan: T, minutesPerWeek: number) {
  if (plan.milestones && plan.milestones.map((milestone) => milestone.day).join(',') !== '30,60,90') throw new Error('Invalid milestones');
  // Recovery stays useful elsewhere in the plan. It is not a scheduled first-week task.
  const conditionalCue = /^(?:if\b|on (?:a |your )?(?:busy|difficult) (?:day|week)\b|when (?:i am|i feel|i['’]m|you are|you feel|you['’]re) (?:too tired|too busy|exhausted|overwhelmed|low on energy)\b)/i;
  const fallbackTask = /^(?:use|try|do|practice) (?:the |your )?(?:fallback|backup|minimum|(?:tired[- ]night|busy[- ]week|low[- ]energy) version)\b/i;
  const regularActions = plan.firstWeek
    .map((action, index) => ({ action, index }))
    .filter(({ action: { title, detail } }) => !conditionalCue.test(title) && !conditionalCue.test(detail) && !fallbackTask.test(title));
  const firstWeek = regularActions.map(({ action }) => action);
  if (!firstWeek.some(action => action.kind === 'practice')) throw new Error('No regular first-week action');
  if (firstWeek.reduce((sum, action) => sum + action.minutes, 0) > minutesPerWeek) throw new Error('First week exceeds time budget');
  if (plan.weeklyRoutine.reduce((sum, action) => sum + action.minutesPerWeek, 0) > minutesPerWeek) throw new Error('Routine exceeds time budget');

  const acquisitions = regularActions.filter(({ action }) => action.kind === 'acquire');
  const brief = plan.resourceBrief;
  const resourceActionIndex = brief ? regularActions.findIndex(({ index }) => index === brief.actionIndex) : -1;
  if ((brief && resourceActionIndex < 0) || acquisitions.length > 1 ||
      acquisitions.some(({ index }) => brief?.actionIndex !== index)) {
    throw new Error('Missing or mismatched resource brief');
  }
  const resourceBrief = brief && { ...brief, actionIndex: resourceActionIndex };
  return { ...plan, firstWeek, resourceBrief };
}
