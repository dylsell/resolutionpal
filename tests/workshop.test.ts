import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  adjustRequest,
  factors,
  nextDiscovery,
  workshopPlan,
  workshopQuestion,
} from '../lib/workshop-schema';
import {
  answers,
  blank,
  changeAnswer,
  fromLegacy,
  MAX_DISCOVERY,
  MIN_DISCOVERY,
  recordWeek,
  validCompanion,
  validWorkshop,
  weekOf,
  type Workshop,
} from '../lib/workshop';
import { goalLabel, type Goal } from '../lib/goal';
import { decideNext } from '../lib/server/workshop';
import { buildReminderSchedule } from '../lib/calendar';
import { newJourney } from '../lib/journey';
import type { ResolutionPlan } from '../lib/types';
import { planAsText } from '../lib/export';

const turns = Array.from({ length: MAX_DISCOVERY }, (_, i) => ({
  question: 'Which ' + i + '?',
  answer: 'Choice ' + i,
  options: ['Choice ' + i, 'Other'],
}));
const result: z.infer<typeof nextDiscovery> = {
  learned: factors.map((factor, i) => ({ factor, turn: i + 1, quote: 'Choice ' + i })),
  irrelevant: [],
  unresolved: null,
  reaction: 'A new place to begin.',
  prop: 'book',
  style: 'matchup',
  dimension: 'outcome',
  decision: 'Which book?',
  question: 'Which opening grabs you?',
  options: ['A solar eclipse', 'A kitten', 'A haunted house'],
  resource: null,
  art: ['star', 'heart', 'book'],
  hatIdea: 'A talking moon',
};
const chosen = { kind: 'weeks', activity: 'Read', minutes: 10, sessions: 3, count: 40 } satisfies Goal;
function request(n: number) {
  const transcript = answers(turns.slice(0, n));
  // Include the concrete goal and a decision to restart for readiness tests.
  if (n >= 3) transcript[1].dimension = 'outcome';
  if (n >= 5) {
    transcript[3] = {
      ...transcript[3],
      question: 'How far?',
      answer: goalLabel(chosen),
      dimension: 'horizon',
    };
    transcript[2].dimension = 'experience';
    transcript[1].dimension = 'personal_value';
  }
  if (n >= 9) {
    transcript[5].dimension = 'resources';
    transcript[7].dimension = 'friction';
    transcript[8].dimension = 'recovery';
  }
  return {
    goal: n >= 5 ? chosen : undefined,
    workshop: true as const,
    answers: transcript,
    minutesPerWeek: 30,
    requestId: crypto.randomUUID(),
  };
}
const review: Workshop = {
  turns: turns.slice(0, 10),
  position: 9,
  minutes: 30,
  date: '2027-01-01',
  page: 'review',
  ready: { ready: true, reaction: 'Here goes!', resource: null },
};
const intake = { ...newJourney().intake, startDate: '2027-01-01' };
const plan: ResolutionPlan = {
  title: 'Make things',
  resolution: 'Make things that move',
  why: 'For fun',
  successMeasure: 'A working toy',
  firstWeek: [{ kind: 'practice', title: 'Roll a wheel', minutes: 5, detail: 'Try a wheel.' }],
  weeklyRoutine: [],
  milestones: [],
  yearPath: null,
  reflection: 'What next?',
  encouragement: 'Go for it!',
  minimumVersion: 'Try it',
  obstaclePlan: 'Try tomorrow',
};

describe('Pal’s workshop', () => {
  it('reserves weekly time and date within the 12 to 20 question range', () => {
    expect(MIN_DISCOVERY + 2).toBe(12);
    expect(MAX_DISCOVERY + 2).toBe(20);
    for (let i = 1; i <= 18; i++) {
      expect(workshopPlan.safeParse({ ...request(i), startDate: intake.startDate }).success).toBe(i >= 10);
      expect(decideNext(request(i), i < 10 ? { ...result, learned: [] } : result).ready).toBe(i >= 10);
    }
    const extra = { ...request(18), answers: answers([...turns, turns[0]]) };
    expect(workshopPlan.safeParse({ ...extra, startDate: intake.startDate }).success).toBe(false);
    expect(workshopQuestion.safeParse(extra).success).toBe(false);
  });
  it('always makes a pitch at the limit, without allowing a final clarification', () => {
    const gap = {
      ...result,
      learned: result.learned.filter((f) => f.factor !== 'context'),
      unresolved: 'Missing venue',
    };
    expect(decideNext(request(17), gap).ready).toBe(false);
    expect(decideNext(request(18), gap).ready).toBe(true);
    expect(
      workshopPlan.safeParse({ ...request(18), startDate: intake.startDate, clarification: {} }).success,
    ).toBe(false);
  });
  it('keeps exploring when evidence is missing or points beyond selected answers', () => {
    const gap = { ...result, learned: result.learned.filter((l) => l.factor !== 'context') };
    expect(decideNext(request(10), gap).ready).toBe(false);
    expect(decideNext(request(10), { ...gap, irrelevant: ['context'] }).ready).toBe(true);
    expect(
      decideNext(request(10), {
        ...gap,
        learned: [...gap.learned, { factor: 'context', turn: 11, quote: 'Choice 10' }],
      }).ready,
    ).toBe(false);
    expect(
      decideNext(request(10), {
        ...gap,
        learned: [...gap.learned, { factor: 'context', turn: 3, quote: 'Other' }],
      }).ready,
    ).toBe(false);
  });
  it('offers a distinct surprise without losing an option or a turn', () => {
    const reply = decideNext(request(1), { ...result, learned: [] });
    if (reply.ready) throw Error();
    expect(reply.question.options).toEqual([...result.options, result.hatIdea]);
    const duplicate = decideNext(request(1), { ...result, learned: [], hatIdea: 'A KITTEN' });
    if (duplicate.ready) throw Error();
    expect(duplicate.question.options).toEqual(result.options);
  });
  it('rejects repeated questions or choices', () => {
    const rerouted = decideNext(request(3), { ...result, question: turns[0].question });
    expect(rerouted).toMatchObject({ ready: false, question: { dimension: 'experience' } });
    if (!rerouted.ready) expect(rerouted.question.question).not.toBe(turns[0].question);
    expect(() => decideNext(request(3), { ...result, options: ['A', 'B', 'a'] })).toThrow();
  });
  it('allows a distinct follow-up that serves the same decision', () => {
    const interview = request(2);
    const decision = 'This choice will determine the first making project.';
    interview.answers[1] = {
      ...interview.answers[1],
      dimension: 'outcome',
      question: 'What do you want to make first?',
      answer: 'Something useful',
      decision,
    };
    const reply = decideNext(interview, {
      ...result,
      unresolved: 'No object yet',
      learned: [],
      question: 'What kind of useful thing do you want to make first?',
      options: ['A phone stand', 'A cable organizer', 'A small shelf'],
      decision,
    });
    expect(reply).toMatchObject({
      ready: false,
      question: { question: 'What kind of useful thing do you want to make first?' },
    });
  });
  it('collects the time budget early and explicitly', () => {
    const w = changeAnswer({ turns: turns.slice(0, 3), position: 2, page: 'answer' }, 'Other');
    expect(w.page).toBe('time');
    expect(w.date).toBeUndefined();
    expect(workshopQuestion.safeParse({ ...request(3), minutesPerWeek: undefined }).success).toBe(false);
  });
  it('branches on an edit and discards stale decisions, search, and pitch readiness', () => {
    const state = { ...review, position: 1, page: 'answer' as const };
    expect(changeAnswer(state, 'Choice 1').turns).toHaveLength(10);
    const edited = changeAnswer(state, 'An entirely different subject', 'written');
    expect(edited.turns).toHaveLength(2);
    expect(edited.ready).toBeUndefined();
    expect(edited.minutes).toBe(30);
    expect(validWorkshop(edited)).toBe(true);
  });
  it('preserves old draft answers without accepting the old early exit', () => {
    const w = fromLegacy({
      turns: turns.slice(0, 5),
      readyAfter: 4,
      step: 13,
      minutesPerWeek: null,
      startDate: null,
    });
    expect(w.page).toBe('time');
    expect(w.turns).toHaveLength(5);
    expect(w.ready).toBeUndefined();
    expect(validWorkshop(w)).toBe(true);
  });
  it('rejects broken local drafts and keeps complete ones', () => {
    expect(validWorkshop(review)).toBe(true);
    expect(validWorkshop(blank())).toBe(true);
    expect(validWorkshop({ ...review, date: '2026-02-30' })).toBe(false);
    expect(validWorkshop({ ...review, turns: [] })).toBe(false);
    expect(validWorkshop({ ...review, ready: undefined })).toBe(false);
  });
  it('allows one sentence at selected points only', () => {
    for (const i of [0, 1, 2, 5, 8, 12, 16, 17]) {
      const body = request(18);
      body.answers[i].source = 'written';
      expect(workshopQuestion.safeParse(body).success).toBe(![2, 17].includes(i));
      body.answers[i].answer = 'one\ntwo';
      expect(workshopQuestion.safeParse(body).success).toBe(false);
    }
  });
  it('only accepts bounded revision intents', () => {
    const body = { ...request(12), startDate: intake.startDate };
    const revision = { title: plan.title, resolution: plan.resolution, start: 'Begin', intent: 'easier' };
    expect(workshopPlan.safeParse({ ...body, revision }).success).toBe(true);
    expect(workshopPlan.safeParse({ ...body, revision: { ...revision, intent: 'forget' } }).success).toBe(
      false,
    );
  });
  it('limits weekly coaching to the current goal and obstacle', () => {
    const input = {
      resolution: plan.resolution,
      action: 'Make a toy',
      fallback: 'Try a wheel',
      obstacle: 'time',
      minutesPerWeek: 10,
      requestId: crypto.randomUUID(),
    };
    expect(adjustRequest.safeParse(input).success).toBe(true);
    expect(adjustRequest.safeParse({ ...input, answers: turns }).success).toBe(false);
  });
});

describe('weekly progress', () => {
  it('uses weeks anchored to the chosen date across DST, leap days, and year boundaries', () => {
    expect(weekOf('2026-12-31', '2027-01-07')).toBe(1);
    expect(weekOf('2028-02-28', '2028-03-05')).toBe(0);
    expect(weekOf('2027-03-10', '2027-03-17')).toBe(1);
  });
  it('updates this week in place, preserves earlier successes and allows missed weeks', () => {
    const a = recordWeek(plan, intake.startDate, 'little', '2027-01-02');
    const b = recordWeek({ ...plan, companion: a }, intake.startDate, 'full', '2027-01-07');
    const c = recordWeek({ ...plan, companion: b }, intake.startDate, 'stuck', '2027-01-29');
    expect(c.weeks?.map((w) => w.outcome)).toEqual(['full', 'stuck']);
    expect(validCompanion(c)).toBe(true);
    expect(validCompanion({ ...c, weeks: [{ day: 'no', outcome: 'full' }] })).toBe(false);
    expect(planAsText({ ...plan, companion: c }, intake)).toContain('2027-01-29 · Got stuck');
  });
  it('stops reminders after an explicit finish', () => {
    const result = buildReminderSchedule(
      { ...plan, companion: { finished: true } },
      intake,
      { weekday: 1, time: '09:00' },
      new Date(2026, 11, 29),
    );
    expect(result).toMatchObject({ kickoff: null, weekly: null, reviews: [] });
  });
});
