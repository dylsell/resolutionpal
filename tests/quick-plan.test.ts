import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildReminderSchedule } from '../lib/calendar';
import { planAsText } from '../lib/export';
import { setFirstWeekProgress } from '../lib/first-week';
import { goalProgress, validGoal } from '../lib/goal';
import { newJourney, readJourney } from '../lib/journey';
import {
  buildQuickPlan,
  isQuickInput,
  quickActivities,
  quickCues,
  quickMinutes,
  quickObstacles,
  suggestActivities,
  type QuickInput,
} from '../lib/quick-plan';
import { intakeSchema, validateCoachedPlan } from '../lib/schemas';
import { logUnits, topics } from '../lib/workshop';

const base: QuickInput = {
  activity: 'Take a walk',
  minutes: 15,
  days: 3,
  cue: 'After dinner',
  obstacle: 'Too little time',
  startDate: '2027-01-01',
};

afterEach(() => vi.unstubAllGlobals());

describe('quick plans', () => {
  it('offers specific matches before topic ideas without rewriting the user’s own action', () => {
    expect(suggestActivities('Read more!')).toEqual(['Read for pleasure']);
    expect(suggestActivities('get fit')).toEqual(quickActivities[0].map((a) => a.label));
    expect(suggestActivities('mindfulness')).toEqual(['Meditate']);
    expect(suggestActivities('I want to learn Spanish')).toEqual(['Learn a language']);
    expect(suggestActivities('  ')).toEqual([]);
    expect(suggestActivities('Bake bread')).toEqual([]);
    expect(suggestActivities('walk, write, draw, dance, and read')).toHaveLength(3);
    expect(buildQuickPlan({ ...base, activity: 'Read more' }).plan.title).toBe('Read more');
  });

  it('offers three distinct first attempts for each home topic', () => {
    expect(quickActivities).toHaveLength(topics.length - 1); // Surprise me reuses these activities.
    expect(quickActivities.every((group) => group.length === 3)).toBe(true);
    const ideas = quickActivities.flat();
    for (const field of ['label', 'first', 'tiny', 'why', 'twist', 'project'] as const) {
      expect(new Set(ideas.map((idea) => idea[field])).size).toEqual(ideas.length);
    }
    for (const idea of ideas) {
      const { plan } = buildQuickPlan({ ...base, activity: idea.label });
      expect(plan.firstWeek[0]).toMatchObject({ kind: 'practice', title: idea.first });
      expect(plan.firstSession?.steps).toEqual(idea.steps);
      expect(plan.minimumVersion).toBe(idea.tiny);
      expect(plan.why).toBe(idea.why);
      expect(plan.yearPath?.stages.map((stage) => stage.detail)).toEqual(
        expect.arrayContaining([idea.twist, idea.project]),
      );
    }
  });

  it('fits every activity and obstacle into the existing coaching and storage contracts', () => {
    for (const activity of [...quickActivities.flat().map((idea) => idea.label), 'A'.repeat(46)]) {
      for (const obstacle of quickObstacles) {
        const input = {
          ...base,
          activity,
          obstacle,
          days: 6,
          weekdays: [0, 1, 2, 3, 4, 5],
          minutes: 30,
          cue: 'B'.repeat(60),
          reason: 'C'.repeat(180),
        };
        const saved = buildQuickPlan(input);
        const { plan, intake } = saved;
        expect(intakeSchema.parse(intake)).toEqual(intake);
        expect(validGoal(plan.goal!, intake.minutesPerWeek)).toBe(true);

        // Exercise the model's length, budget and structure checks too. The client
        // stores the normalized result, so restore the model-only schedule fields.
        const { goal, companion, milestones, weeklyRoutine, ...coached } = plan;
        const checked = validateCoachedPlan(
          {
            ...coached,
            resourceBrief: null,
            firstSession: { ...plan.firstSession, finishAfterMinutes: null },
            weeklyRoutine: weeklyRoutine.map((row) => ({
              ...row,
              sessionsPerWeek: input.days,
              minutesPerSession: input.minutes,
            })),
          },
          intake.minutesPerWeek,
          true,
        );
        expect(checked.firstSession).toMatchObject(plan.firstSession!);

        const stored = JSON.stringify({ ...newJourney(), ...saved, quick: input });
        vi.stubGlobal('window', { localStorage: { getItem: () => stored } });
        expect(readJourney()).toMatchObject({ plan, quick: input });
      }
    }
  });

  it('keeps a custom tiny step in the plan, restart advice and exports', () => {
    const tiny = 'Play two bars of my favorite song from memory.';
    const input = { ...base, activity: 'Practice guitar', tiny };
    const { plan, intake } = buildQuickPlan(input);
    expect(plan.minimumVersion).toBe(tiny);
    expect(plan.yearPath?.stages.find((s) => s.throughMonth === 9)?.nextAttempt).toBe(tiny);
    expect(planAsText(plan, intake)).toContain(tiny);
    expect(buildQuickPlan({ ...input, tiny: '  ' }).plan.minimumVersion).toContain('Practice guitar');
    expect(isQuickInput({ ...base, tiny: 'x'.repeat(140) })).toBe(true);
  });

  it('names the chosen weekdays and schedules the first practice within the start week', () => {
    const weekdays = [5, 3, 1];
    const { plan, intake } = buildQuickPlan({ ...base, weekdays, startDate: '2027-01-02' }); // Saturday
    expect(plan.resolution).toContain('After dinner on Mondays, Wednesdays, and Fridays');
    expect(plan.firstWeek[0].detail).toContain('Jan 4');
    expect(plan.weeklyRoutine[0].frequency).toContain('Mon, Wed, Fri');
    expect(planAsText(plan, intake)).toContain(plan.resolution);
    expect(weekdays).toEqual([5, 3, 1]);
    const sunday = buildQuickPlan({ ...base, days: 1, weekdays: [0], startDate: '2027-01-03' });
    expect(sunday.plan.firstWeek[0].detail).toContain('Jan 3');
    expect(sunday.plan.resolution).toContain('on Sundays');
    expect(sunday.plan.weeklyRoutine[0].minutesPerWeek).toBe(base.minutes);
  });

  it('keeps the annual measure, the session and the time budget in sync at every pace', () => {
    for (const minutes of quickMinutes) {
      for (let days = 1; days <= 7; days++) {
        const { intake, plan } = buildQuickPlan({ ...base, days, minutes });
        expect(intake.minutesPerWeek).toBe(minutes * days);
        expect(plan.goal).toEqual({
          kind: 'weeks',
          activity: base.activity,
          minutes,
          sessions: days,
          count: 44,
        });
        expect(plan.firstWeek[0].minutes).toBe(minutes);
        expect(plan.firstSession?.doneWhen).toContain(`${minutes} minutes`);
        expect(plan.weeklyRoutine[0].minutesPerWeek).toBe(minutes * days);
        expect(plan.successMeasure).toContain('8 weeks off');
        expect(plan.resolution).not.toContain('1 days');
      }
    }
  });

  it('changes the recovery advice with the obstacle and preserves a custom activity, cue and reason', () => {
    const input = {
      ...base,
      activity: '  Practice a Bach invention  ',
      cue: 'When I get home',
      reason: 'I want to play this with my sister.',
      startDate: '2028-02-29',
    };
    const versions = quickObstacles.map((obstacle) => buildQuickPlan({ ...input, obstacle }));
    expect(new Set(versions.map((v) => v.plan.obstaclePlan)).size).toBe(quickObstacles.length);
    const { plan, intake } = versions[0];
    expect(plan.minimumVersion).toContain(input.activity.trim());
    expect(plan.resolution).toContain(input.cue);
    expect(plan.why).toBe(input.reason);
    expect(intake.startDate).toBe(input.startDate);
    const text = planAsText(plan, intake);
    for (const line of [
      input.reason,
      input.activity.trim(),
      plan.minimumVersion,
      plan.obstaclePlan,
      '0 / 44',
    ]) {
      expect(text).toContain(line);
    }
    const calendar = buildReminderSchedule(plan, intake, { weekday: 3, time: '10:00' }, new Date(2027, 0, 1));
    expect(calendar.kickoff).toBe(input.startDate);
    expect(calendar.reviews).toHaveLength(plan.yearPath!.stages.length);
  });

  it('distinguishes a tiny attempt from meeting the weekly target and keeps earlier weeks after a gap', () => {
    const { plan, intake } = buildQuickPlan({ ...base, cue: quickCues[0] });
    const tiny = setFirstWeekProgress(plan, intake, { type: 'smaller' }, intake.startDate);
    expect(tiny.events).toEqual(['smaller_attempted']);
    expect(tiny.progress.completed).toEqual([]);
    const { goal } = plan;
    if (goal?.kind !== 'weeks') throw new Error('Expected a weekly practice');
    plan.companion = logUnits(plan, intake.startDate, 0, 2, '2027-01-03');
    expect(goalProgress(goal, plan.companion.tallies!)).toBe(0);
    plan.companion = logUnits(plan, intake.startDate, 0, 3, '2027-01-04');
    plan.companion = logUnits(plan, intake.startDate, 4, 3, '2027-02-01');
    expect(goalProgress(goal, plan.companion.tallies!)).toBe(2);
    expect(planAsText(plan, intake)).toContain('2 / 44');
  });

  it('rejects invalid saved fields and dates before compiling a plan', () => {
    expect(isQuickInput(null)).toBe(false);
    expect(isQuickInput(base)).toBe(true);
    for (const change of [
      { days: 0 },
      { days: 8 },
      { days: 2.5 },
      { minutes: 60 },
      { minutes: '15' },
      { weekdays: [0, 1] },
      { weekdays: [1, 1, 2] },
      { weekdays: [0, 1, 7] },
      { weekdays: [0, 2, -1] },
      { startDate: '2027-02-29' },
      { startDate: '2027-01-42' },
      { startDate: '2028-1-1' },
      { activity: '  ' },
      { activity: 'x'.repeat(47) },
      { reason: 'x'.repeat(181) },
      { cue: '' },
      { tiny: 'x'.repeat(141) },
      { tiny: 12 },
      { activity: 'Jump\nRun' },
      { cue: 12 },
      { obstacle: 'unknown' },
    ]) {
      const value = { ...base, ...change };
      expect(isQuickInput(value)).toBe(false);
      expect(() => buildQuickPlan(value as QuickInput)).toThrow(RangeError);
    }
  });
});

describe('changing the plan after a break', () => {
  it('uses the chosen target throughout the year', () => {
    expect(isQuickInput({ ...base, weeks: 0 })).toBe(false);
    expect(isQuickInput({ ...base, weeks: 53 })).toBe(false);
    const { plan, intake } = buildQuickPlan({ ...base, weeks: 30 });
    expect(plan.resolution).toContain('30 weeks');
    expect(plan.successMeasure).toContain('22 weeks off');
    expect(plan.yearPath?.stages.at(-1)?.check).toContain('30 weeks');
    expect(planAsText(plan, intake)).toContain('0 / 30');
  });
});
