import { describe, expect, it } from 'vitest';
import { agenda, citationsFor, concrete, needsGoal, needsVision, responseFor } from '../lib/server/agenda';
import { offerGoal, offerVision, type DiscoveryRequest } from '../lib/server/workshop';
import { workshopQuestion } from '../lib/workshop-schema';
import { adjustGoal, cadence, capacity, goalLabel, goalProgress, type Goal, type Vision } from '../lib/goal';
import {
  budgetAfter,
  changeAnswer,
  chosenVision,
  logUnits,
  recordWeek,
  validWorkshop,
  type Workshop,
} from '../lib/workshop';
import type { ResolutionPlan } from '../lib/types';

const maker: Vision = {
  kind: 'series',
  title: 'A collection of moving inventions',
  prerequisite: 'resources',
};
const robot = {
  dimension: 'outcome',
  question: 'What would you love to make?',
  answer: 'A small wheeled robot',
} as const;
const spark = {
  dimension: 'enjoyment',
  question: 'What draws you to the robot?',
  answer: 'Getting the wheels to turn',
} as const;
const pick = { dimension: 'vision', question: 'How do you picture next year?', answer: maker.title } as const;
const category = { question: 'Where do we start?', answer: 'Make something' };
const req = (answers: DiscoveryRequest['answers']): DiscoveryRequest => ({
  workshop: true,
  ambitionFirst: true,
  requestId: crypto.randomUUID(),
  answers,
});
const estimate = {
  kind: 'total',
  unit: 'different moving inventions',
  count: 6,
  minutesPerUnit: 180,
} satisfies Goal;
const targets = {
  question: 'Which schedule works?',
  reaction: 'Plenty of room to experiment.',
  targets: [estimate, { ...estimate, count: 4 }, { ...estimate, count: 3 }],
};

describe('building the ambition', () => {
  it('will not treat a category or a way to get started as an activity', () => {
    const r = req([category]);
    r.facts = [
      { factor: 'aim', turn: 1, quote: 'Make something' },
      { factor: 'motivation', turn: 1, quote: 'Make' },
    ];
    expect(citationsFor(r)).toEqual([]);
    expect(agenda(r)).toEqual(['outcome']);
    for (const answer of [
      'A small model',
      'I want a kit',
      'Make something with a kit',
      'Use a template',
      'Make something',
      'A starter kit',
    ]) {
      expect(concrete(answer)).toBe(false);
      const vague = req([
        category,
        { ...robot, answer },
        spark,
        { question: 'When?', answer: 'Morning' },
        { question: 'Where?', answer: 'Home' },
      ]);
      vague.minutesPerWeek = 60;
      expect(needsGoal(vague)).toBe(false);
      expect(needsVision(vague)).toBe(false);
      expect(agenda(vague)).toEqual(['outcome']);
    }
    expect(concrete('A model train kit')).toBe(true);
  });
  it('asks why, invites a particular future and then checks ability and access before committing', () => {
    const r = req([category, robot]);
    expect(agenda(r)).toEqual(['enjoyment', 'personal_value']);
    r.answers.push(spark);
    expect(workshopQuestion.safeParse(r).success).toBe(true);
    expect(needsVision(r)).toBe(true);
    r.vision = maker;
    expect(workshopQuestion.safeParse(r).success).toBe(false);
    r.answers.push(pick);
    expect(workshopQuestion.safeParse(r).success).toBe(false);
    r.minutesPerWeek = 30;
    expect(workshopQuestion.safeParse(r).success).toBe(true);
    expect(agenda(r)).toEqual(['experience']);
    r.answers.push({
      question: 'What experience do you have?',
      answer: 'First build',
      dimension: 'experience',
    });
    expect(needsGoal(r)).toBe(false);
    expect(agenda(r)).toEqual(['resources']);
    r.answers.push({
      question: 'What do you already have?',
      answer: 'I need a beginner kit',
      dimension: 'resources',
    });
    expect(needsGoal(r)).toBe(true);
    const choice = offerGoal(r, targets);
    if (choice.ready) throw Error();
    expect(choice.question.options[0]).toEqual('6 different moving inventions in 12 months');
    expect(cadence(estimate)).toBe('One every 2 months · About 25 min/week');
    expect(capacity(estimate, 30)).toBe(7);
    expect(adjustGoal({ ...estimate, count: 7 }, 'bigger', 30, maker)).toMatchObject({ count: 7 });
    expect(adjustGoal({ ...estimate, count: 12 }, 'bigger', 120, maker)).toMatchObject({ count: 12 });
    expect(() =>
      offerGoal(r, { ...targets, targets: targets.targets.map((t) => ({ ...t, unit: 'sessions' })) }),
    ).toThrow();
    r.answers.push({ dimension: 'horizon', question: choice.question.question, answer: goalLabel(estimate) });
    r.goal = estimate;
    expect(agenda(r)).toEqual(['cue', 'friction']);
    r.answers.push({ dimension: 'friction', question: 'Biggest challenge?', answer: 'A missing part' });
    expect(agenda(r)).toEqual(['cue', 'recovery']);
  });
  it('places the budget after the actual vision and forgets a downstream choice when an earlier answer changes', () => {
    const r = req([category, robot, spark]);
    const offer = offerVision(r, {
      question: pick.question,
      reaction: 'Let’s imagine it!',
      visions: [
        maker,
        { ...maker, title: 'A tiny mechanical town' },
        { ...maker, title: 'A tabletop arcade' },
      ],
    });
    if (offer.ready) throw Error();
    const w: Workshop = {
      ambitionFirst: true,
      page: 'answer',
      position: 3,
      turns: [...r.answers.map((t) => ({ ...t, options: [t.answer, 'Other'] })), offer.question],
    };
    expect(budgetAfter(w)).toBe(4);
    expect(budgetAfter({ ...w, ambitionFirst: undefined })).toBe(3);
    const chosen = changeAnswer(w, maker.title);
    expect(chosen.page).toBe('time');
    expect(chosenVision(chosen.turns)).toEqual(maker);
    expect(validWorkshop(chosen)).toBe(true);
    expect(chosenVision(changeAnswer({ ...chosen, position: 1 }, 'Other').turns)).toBeUndefined();
  });
  it('rejects a walking target that requires jogging even if the estimate is implausibly low', () => {
    const vision: Vision = { kind: 'milestone', title: 'Explore my city on foot', prerequisite: 'setting' };
    const r = req([
      { question: 'Where do we begin?', answer: 'Move more' },
      { ...robot, answer: 'Walking' },
      { ...pick, answer: vision.title },
    ]);
    r.minutesPerWeek = 30;
    r.vision = vision;
    const result = offerGoal(r, {
      ...targets,
      targets: [300, 100, 75].map((count) => ({ ...estimate, count, unit: 'km on foot', minutesPerUnit: 3 })),
    });
    if (result.ready) throw Error();
    expect(result.question.options).toEqual(['100 km on foot in 12 months', '75 km on foot in 12 months']);
    expect(result.question.targets?.[0]).toMatchObject({ minutesPerUnit: 12 });
  });
  it('honors volunteered answers and uses the spare turn to learn about adjustment', () => {
    const r = req([
      {
        ...category,
        source: 'written',
        answer: 'I love scenic walks after breakfast and already walk twice a week.',
      },
    ]);
    r.facts = [
      { turn: 1, factor: 'aim', quote: 'walks' },
      { turn: 1, factor: 'taste', quote: 'scenic' },
      { turn: 1, factor: 'rhythm', quote: 'after breakfast' },
      { turn: 1, factor: 'experience', quote: 'twice a week' },
    ];
    expect(needsVision(r)).toBe(true);
    r.vision = { title: 'A year of scenic walks', kind: 'practice', prerequisite: 'none' };
    r.answers.push({ ...pick, answer: r.vision.title });
    r.minutesPerWeek = 30;
    expect(needsGoal(r)).toBe(true);
    r.goal = { kind: 'weeks', activity: 'Walk', minutes: 15, sessions: 2, count: 40 };
    r.answers.push({ question: 'Which pace?', answer: goalLabel(r.goal), dimension: 'horizon' });
    expect(agenda(r)).toEqual(['friction']);
    r.answers.push({ question: 'Biggest obstacle?', answer: 'Rain', dimension: 'friction' });
    expect(agenda(r)).toEqual(['recovery']);
    r.answers.push({ question: 'How to restart?', answer: 'Take a covered route', dimension: 'recovery' });
    expect(agenda(r)).toEqual(['adaptation']);
  });

  it('uses a complete reaction when a model cuts the thought short', () => {
    expect(responseFor('cue', 'That’s a start and it’s enough to')).toMatch(/[.!?]$/);
    expect(responseFor('vision', 'That’s one clever tiny machine! It')).toEqual(
      'That’s one clever tiny machine!',
    );
  });
});

it('logs a day and a check-in together without adding a full week, and keeps explicit reflections after corrections', () => {
  const start = '2027-01-01',
    today = '2027-01-16';
  const goal = { kind: 'weeks', activity: 'Walk', count: 40, minutes: 15, sessions: 2 } satisfies Goal;
  const p = { goal } as ResolutionPlan;
  p.companion = logUnits(p, start, 2, 1, today);
  expect(p.companion.weeks).toMatchObject([{ day: today, outcome: 'full' }]);
  expect(goalProgress(goal, p.companion.tallies!)).toBe(0);
  p.companion = logUnits(p, start, 2, 2, today);
  expect(goalProgress(goal, p.companion.tallies!)).toBe(1);
  p.companion = logUnits(p, start, 0, 1, today);
  expect(p.companion.weeks?.at(-1)?.day).toBe(today);
  p.companion = logUnits(p, start, 0, 0, today);
  expect(p.companion.weeks?.length).toBe(1);
  p.companion = recordWeek(p, start, 'stuck', today);
  p.companion = logUnits(p, start, 2, 0, today);
  expect(p.companion.tallies).toEqual([]);
  expect(p.companion.weeks).toEqual([{ day: today, outcome: 'stuck' }]);
});
