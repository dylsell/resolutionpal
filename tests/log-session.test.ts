import { describe, expect, it } from 'vitest';
import { addDays } from '../lib/dates';
import { canCreditDay, logSession } from '../lib/log-session';
import type { Intake, ResolutionPlan } from '../lib/types';
import { logUnits, recordWeek, validCompanion } from '../lib/workshop';

const start = '2027-01-01';
const intake: Intake = {
  goal: 'Read each week',
  motivation: 'Explore',
  success: 'Keep reading',
  baseline: 'Sometimes',
  obstacle: 'Busy',
  minutesPerWeek: 30,
  startDate: start,
};
const plan: ResolutionPlan = {
  title: 'Read',
  resolution: 'I will read after lunch.',
  why: 'Explore',
  successMeasure: 'Three days a week',
  goal: { kind: 'weeks', activity: 'Read', minutes: 10, sessions: 3, count: 44 },
  firstWeek: [
    { title: 'Find a book', detail: 'Look on the shelf.', minutes: 2, kind: 'acquire' },
    { title: 'Read', detail: 'Open the book.', minutes: 10, kind: 'practice' },
  ],
  weeklyRoutine: [{ action: 'Read', frequency: 'After lunch', minutesPerWeek: 30 }],
  minimumVersion: 'Read a line.',
  obstaclePlan: 'Try a short story.',
  milestones: [],
  reflection: 'A favorite author?',
  encouragement: 'Come back soon.',
  companion: { accepted: true, pin: 'book' },
};

describe('logging a focus session', () => {
  it('keeps preparation separate and never undoes a previously finished step', () => {
    const prep = logSession(plan, intake, 'step', 0, true, start);
    expect(prep.events).toEqual(['first_step_done']);
    expect(prep.plan.firstWeekProgress).toEqual({ completed: [0], firstStepOn: start });
    expect(prep.plan.companion).toEqual(plan.companion);
    expect(logSession(prep.plan, intake, 'step', 0, true, start)).toEqual({ plan: prep.plan, events: [] });
    expect(canCreditDay(prep.plan, intake, start)).toBe(true);
    const practice = logSession(prep.plan, intake, 'step', 1, false, start);
    expect(practice.events).toEqual([
      'first_practice_attempted',
      'first_practice_week_one',
      'week_checked',
      'week_attempt',
    ]);
    expect(practice.plan.firstWeekProgress?.completed).toEqual([0, 1]);
    expect(practice.plan.companion?.tallies).toBeUndefined();
    expect(canCreditDay(practice.plan, intake, start)).toBe(true);
    expect(plan.firstWeekProgress).toBeUndefined();
  });

  it('credits only distinct dates, independent of later reflections, and respects manual corrections', () => {
    const first = logSession(plan, intake, 'step', 1, true, start).plan;
    expect(first.lastSessionDay).toBe(start);
    expect(first.companion?.tallies).toEqual([{ week: 0, amount: 1 }]);
    expect(first.companion?.pin).toBe('book');
    const repeat = logSession(first, intake, 'weekly', -1, true, start);
    expect(repeat).toEqual({ plan: first, events: [] });
    const reflection = { ...first, companion: recordWeek(first, start, 'stuck', start) };
    expect(canCreditDay(reflection, intake, start)).toBe(false);
    const tomorrow = addDays(start, 1);
    expect(canCreditDay(reflection, intake, tomorrow)).toBe(true);
    const second = logSession(reflection, intake, 'weekly', -1, true, tomorrow).plan;
    expect(second.companion?.tallies).toEqual([{ week: 0, amount: 2 }]);
    expect(logUnits(second, start, 0, 0, tomorrow).weeks).toEqual([{ day: tomorrow, outcome: 'full' }]);
    const manual = { ...plan, companion: logUnits(plan, start, 0, 1, tomorrow) };
    expect(canCreditDay(manual, intake, tomorrow)).toBe(false);
    expect(canCreditDay(manual, intake, addDays(start, 2))).toBe(true);
  });

  it('keeps a tiny attempt without downgrading a full one, even across weeks', () => {
    const full = logSession(plan, intake, 'weekly', -1, true, start).plan;
    expect(full.firstWeekProgress).toEqual({ completed: [], firstPracticeOn: start });
    const small = logSession(full, intake, 'tiny', 1, true, addDays(start, 1));
    expect(small.events).toEqual(['smaller_attempted']);
    expect(small.plan.companion).toEqual(full.companion);
    expect(small.plan.firstWeekProgress?.smallerTried).toBe(true);
    const back = logSession(small.plan, intake, 'tiny', -1, true, addDays(start, 21));
    expect(back.events).toEqual(['week_checked', 'week_little', 'week_return']);
    expect(back.plan.firstWeekProgress).toEqual(small.plan.firstWeekProgress);
    expect(back.plan.companion?.weeks?.at(-1)?.outcome).toBe('little');
    expect(back.plan.companion?.tallies).toEqual(full.companion?.tallies);
    expect(validCompanion(back.plan.companion!)).toBe(true);
  });

  it('does not invent finished units or mark a one-off project complete', () => {
    const total: ResolutionPlan = { ...plan, goal: { kind: 'total', count: 12, unit: 'books' } };
    const single: ResolutionPlan = {
      ...plan,
      goal: { kind: 'once', finish: 'Read a novel' },
      yearPath: null,
    };
    for (const variant of [total, single]) {
      expect(canCreditDay(variant, intake, start)).toBe(false);
      const { plan: tried } = logSession(variant, intake, 'step', 1, true, start);
      expect(tried.companion?.weeks).toEqual([{ day: start, outcome: 'full' }]);
      expect(tried.companion?.tallies).toBeUndefined();
      expect(tried.companion?.finished).toBeUndefined();
    }
  });

  it('records attempts outside the year without adding a check-in or a day', () => {
    for (const today of ['2026-12-31', '2028-01-01']) {
      expect(canCreditDay(plan, intake, today)).toBe(false);
      const result = logSession(plan, intake, 'step', 1, true, today);
      expect(result.plan.firstWeekProgress?.firstPracticeOn).toBe(today);
      expect(result.plan.companion).toEqual(plan.companion);
      expect(result.events).toEqual(['first_step_done', 'first_practice_attempted']);
    }
    expect(canCreditDay(plan, intake, addDays(start, 363))).toBe(true);
    expect(canCreditDay(plan, intake, addDays(start, 364))).toBe(false);
  });
});
