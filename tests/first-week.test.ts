import { describe, expect, it } from 'vitest';
import { setFirstWeekProgress } from '../lib/first-week';
import { hostedSupportUrl } from '../lib/support';
import type { Intake, ResolutionPlan } from '../lib/types';

const intake: Intake = {
  goal: 'Make a small plant journal', motivation: 'Notice details on walks', success: 'One painted page',
  baseline: 'I have paper', obstacle: 'Starting in a busy week', minutesPerWeek: 30, startDate: '2027-01-01',
};

const plan: ResolutionPlan = {
  title: 'Paint one leaf',
  resolution: 'I will paint one leaf after my Saturday walk.',
  why: 'Notice the plants on my walks.',
  successMeasure: 'One leaf study in my journal.',
  firstWeek: [
    { title: 'Get basic portable paints', detail: 'Choose a compact set.', minutes: 5, kind: 'acquire' },
    { title: 'Paint a leaf study', detail: 'Start with a pale outline.', minutes: 15, kind: 'practice' },
  ],
  weeklyRoutine: [{ action: 'Paint one leaf', frequency: 'After the Saturday walk', minutesPerWeek: 15 }],
  minimumVersion: 'Paint the silhouette in one color.',
  obstaclePlan: 'If the walk gets rained out, use a photo from the last walk.',
  milestones: [{ day: 30, title: 'A few pages', detail: 'Try different shapes.' }],
  reflection: 'Which shape did I want to paint again?',
  encouragement: 'One leaf is a good start.',
};

describe('first-week progress', () => {
  it('distinguishes a recorded prerequisite from the first real practice', () => {
    const acquired = setFirstWeekProgress(plan, intake, { type: 'step', index: 0 }, '2027-01-01');
    expect(acquired.events).toEqual(['first_step_done']);
    expect(acquired.progress.completed).toEqual([0]);

    const practiced = setFirstWeekProgress({ ...plan, firstWeekProgress: acquired.progress }, intake, { type: 'step', index: 1 }, '2027-01-07');
    expect(practiced.events).toEqual(['first_practice_attempted', 'first_practice_week_one']);
    expect(practiced.progress).toMatchObject({ completed: [0, 1], firstStepOn: '2027-01-01', firstPracticeOn: '2027-01-07' });
  });

  it('allows undo without reporting the same step twice', () => {
    const mark = { type: 'step', index: 1 } as const;
    const first = setFirstWeekProgress(plan, intake, mark, '2027-01-08');
    const undo = setFirstWeekProgress({ ...plan, firstWeekProgress: first.progress }, intake, mark, '2027-01-08');
    const redo = setFirstWeekProgress({ ...plan, firstWeekProgress: undo.progress }, intake, mark, '2027-01-08');

    expect(first.events).toEqual(['first_step_done', 'first_practice_attempted']);
    expect(undo.progress.completed).toEqual([]);
    expect(undo.events).toEqual([]);
    expect(redo.progress.completed).toEqual([1]);
    expect(redo.events).toEqual([]);
  });

  it('keeps the smaller version separate and excludes early practice from the selected start week', () => {
    const smaller = setFirstWeekProgress(plan, intake, { type: 'smaller' }, '2027-01-02');
    const undo = setFirstWeekProgress({ ...plan, firstWeekProgress: smaller.progress }, intake, { type: 'smaller' }, '2027-01-02');
    const repeat = setFirstWeekProgress({ ...plan, firstWeekProgress: undo.progress }, intake, { type: 'smaller' }, '2027-01-03');
    const early = setFirstWeekProgress(plan, intake, { type: 'step', index: 1 }, '2026-12-31');

    expect(smaller.progress).toEqual({ completed: [], smallerTried: true, smallerTriedOn: '2027-01-02' });
    expect(smaller.events).toEqual(['smaller_attempted']);
    expect(undo.progress.smallerTried).toBe(false);
    expect(repeat.events).toEqual([]);
    expect(early.events).toEqual(['first_step_done', 'first_practice_attempted']);
  });

  it('supports a legacy action without guessing that it counts as practice', () => {
    const legacy = { ...plan, firstWeek: [{ ...plan.firstWeek[0], kind: undefined }] };
    expect(setFirstWeekProgress(legacy, intake, { type: 'step', index: 0 }, '2027-01-01').events).toEqual(['first_step_done']);
  });
});

describe('optional support link', () => {
  it('accepts an owner-configured live hosted payment link only', () => {
    const link = 'https://buy.stripe.com/exampleLiveLink0';
    expect(hostedSupportUrl(link)).toBe(link);
    expect(hostedSupportUrl()).toBeUndefined();
    expect(hostedSupportUrl('https://buy.stripe.com/test_demoLink0')).toBeUndefined();
    expect(hostedSupportUrl('https://buy.stripe.com.example.com/exampleLiveLink0')).toBeUndefined();
    expect(hostedSupportUrl('https://someone@buy.stripe.com/exampleLiveLink0')).toBeUndefined();
  });
});
