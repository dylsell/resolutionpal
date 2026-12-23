import { z } from 'zod';
import { ACTIVE_WEEKS, validGoal } from './goal';
import { isQuickInput, type QuickInput } from './quick-plan';
import { safeResourceUrl } from './resources';
import { adaptivePlanResultModelSchema, intakeSchema, planSchema } from './schemas';
import { isSingleLineAnswer } from './quiz';
import { contextFields } from './types';
import { goalSchema } from './workshop-schema';
import { objects, outcomes, validCompanion, weekOf } from './workshop';
import { isYearProgress } from './year-progress';
import type { Intake, ResolutionPlan } from './types';

export const MAX_BACKUP_BYTES = 128 * 1024;
export type PlanSnapshot = { plan: ResolutionPlan; intake: Intake; quick?: QuickInput };

const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((v) => !!v.trim());
const day = z.iso.date().refine((date) => date >= '2020-01-01' && date < '2110-01-01');
const integer = (max: number) => z.int().min(1).max(max);
const quick = z
  .strictObject({
    activity: text(46),
    minutes: integer(30),
    days: integer(7),
    weeks: integer(52).optional(),
    weekdays: z.array(z.int().min(0).max(6)).max(7).optional(),
    cue: text(60),
    obstacle: text(80),
    reason: z.string().max(180).optional(),
    tiny: z.string().max(140).optional(),
    startDate: day,
  })
  .refine(isQuickInput);

const companion = z
  .strictObject({
    accepted: z.literal(true).optional(),
    finished: z.boolean().optional(),
    pin: z.enum(objects).optional(),
    tallies: z
      .array(
        z.strictObject({
          week: z.int().min(0).max(52),
          amount: integer(1_000_000),
          sessions: integer(7).optional(),
          minutes: integer(1200).optional(),
        }),
      )
      .max(53)
      .optional(),
    weeks: z
      .array(
        z.strictObject({
          day,
          outcome: z.enum(outcomes),
          suggestion: text(500).optional(),
          viaMeter: z.literal(true).optional(),
        }),
      )
      .max(104)
      .optional(),
  })
  .refine(validCompanion);

const generated = adaptivePlanResultModelSchema.shape.plan.unwrap().shape;
const base = planSchema.shape;

// Allow both the older untyped steps and the newer coached sessions. The
// server's generated plan schema omits locally earned progress and saved links.
const planSchemaV1 = z.strictObject({
  ...base,
  context: z.partialRecord(z.enum(contextFields), text(240).refine(isSingleLineAnswer)).optional(),
  goal: goalSchema.optional(),
  title: base.title.refine((s) => !/[\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e]/u.test(s)),
  firstWeek: z
    .array(base.firstWeek.element.partial({ kind: true }))
    .min(1)
    .max(3),
  firstSession: generated.firstSession.partial({ finishAfterMinutes: true }).optional(),
  weeklyRoutine: z
    .array(
      generated.weeklyRoutine.element
        .partial({ minutesPerSession: true, sessionsPerWeek: true })
        .extend({ frequency: text(180) })
        .refine(
          ({ minutesPerSession, sessionsPerWeek, minutesPerWeek }) =>
            (minutesPerSession === undefined && sessionsPerWeek === undefined) ||
            (minutesPerSession !== undefined &&
              sessionsPerWeek !== undefined &&
              minutesPerSession * sessionsPerWeek === minutesPerWeek),
        ),
    )
    .min(1)
    .max(5),
  milestones: z.array(base.milestones.element).max(3),
  practiceGuide: base.practiceGuide.optional(),
  maintenance: base.maintenance.optional(),
  resourceBrief: base.resourceBrief.unwrap().partial({ actionIndex: true }).nullish(),
  chosenResource: z
    .strictObject({
      title: text(260),
      sourceUrl: z
        .string()
        .max(2048)
        .regex(/^https:\/\/[^\s\\<>"]+$/i)
        .refine((url) => !!safeResourceUrl(url)),
      sourceNote: text(600).optional(),
    })
    .optional(),
  companion: companion.optional(),
  lastSessionDay: day.optional(),
  firstWeekProgress: z
    .strictObject({
      completed: z.array(z.int().min(0).max(2)).max(3),
      smallerTried: z.boolean().optional(),
      firstStepOn: day.optional(),
      firstPracticeOn: day.optional(),
      smallerTriedOn: day.optional(),
    })
    .optional(),
  yearPath: z
    .strictObject({
      stages: z
        .array(
          z.strictObject({
            throughMonth: integer(12),
            title: text(120),
            detail: text(500),
            check: text(240),
            nextAttempt: text(150).optional(),
            adjustment: text(150).optional(),
          }),
        )
        .min(2)
        .max(12),
    })
    .nullish(),
  yearProgress: z
    .strictObject({
      checkIns: z
        .array(
          z.strictObject({
            throughMonth: integer(12),
            outcome: z.enum(['met', 'retry', 'change']),
          }),
        )
        .max(12),
    })
    .optional(),
});

function consistent({ plan, intake, quick }: PlanSnapshot) {
  const {
    firstWeek,
    firstWeekProgress,
    firstSession,
    resourceBrief,
    yearPath,
    yearProgress,
    companion,
    goal,
  } = plan;
  const { startDate, minutesPerWeek } = intake;
  const completed = firstWeekProgress?.completed ?? [];
  if (new Set(completed).size !== completed.length || completed.some((i) => i >= firstWeek.length))
    return false;
  if (firstSession && !firstWeek.some((step) => step.kind === 'practice')) return false;
  if (resourceBrief && (resourceBrief.actionIndex ?? 0) >= firstWeek.length) return false;
  if (
    yearPath &&
    (yearPath.stages.at(-1)?.throughMonth !== 12 ||
      yearPath.stages.some((stage, i, stages) => i && stage.throughMonth <= stages[i - 1].throughMonth))
  )
    return false;
  if (yearProgress && !isYearProgress(yearProgress, yearPath)) return false;
  if (goal && !validGoal(goal, minutesPerWeek)) return false;
  if (goal && yearPath !== undefined && (goal.kind === 'once') !== (yearPath === null)) return false;
  if (
    firstWeek.reduce((sum, step) => sum + step.minutes, 0) > minutesPerWeek ||
    plan.weeklyRoutine.reduce((sum, routine) => sum + routine.minutesPerWeek, 0) > minutesPerWeek
  )
    return false;
  if (
    quick &&
    (goal?.kind !== 'weeks' ||
      quick.startDate !== startDate ||
      quick.activity.trim() !== goal.activity ||
      (quick.weeks ?? ACTIVE_WEEKS) !== goal.count ||
      quick.days !== goal.sessions ||
      quick.minutes !== goal.minutes ||
      quick.minutes * quick.days !== minutesPerWeek)
  )
    return false;
  if (
    companion?.tallies?.some(
      (t) => !goal || goal.kind === 'once' || (goal.kind === 'weeks' && (t.amount > 7 || t.week >= 52)),
    )
  )
    return false;
  return !companion?.weeks?.some(
    (w, i, weeks) =>
      w.day < startDate || (i > 0 && weekOf(startDate, w.day) <= weekOf(startDate, weeks[i - 1].day)),
  );
}

const fileSchema = z
  .strictObject({
    format: z.literal('resolution-pal'),
    version: z.literal(1),
    savedAt: z.iso.datetime().refine((value) => Number.isFinite(Date.parse(value))),
    // Workshop plans leave unused intake fields blank.
    intake: z.strictObject({
      ...intakeSchema.shape,
      goal: z.string().max(500),
      motivation: z.string().max(1000),
      success: z.string().max(800),
      baseline: z.string().max(800),
      obstacle: z.string().max(800),
    }),
    plan: planSchemaV1,
    quick: quick.optional(),
  })
  .refine(consistent);

export type PlanBackup = z.infer<typeof fileSchema>;

function checkSize(raw: string) {
  if (raw.length > MAX_BACKUP_BYTES || new TextEncoder().encode(raw).length > MAX_BACKUP_BYTES)
    throw new Error('This backup is too large.');
}

// Whitelist only the finished plan and its settings, even when passed a larger journey.
export function createBackup({ plan, intake, quick }: PlanSnapshot) {
  const file = fileSchema.parse({
    format: 'resolution-pal',
    version: 1,
    savedAt: new Date().toISOString(),
    plan,
    intake,
    quick,
  });
  const raw = JSON.stringify(file);
  checkSize(raw);
  return raw;
}

export function parseBackup(raw: string): PlanBackup {
  checkSize(raw);
  return fileSchema.parse(JSON.parse(raw));
}
