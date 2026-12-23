import { describe, expect, it } from 'vitest';
import { agenda, citationsFor, missing, needsGoal } from '../lib/server/agenda';
import {
  type DiscoveryRequest,
  decideNext,
  weeklyPromise,
  exploreNext,
  offerGoal,
} from '../lib/server/workshop';
import { goalLabel, validGoal, type Goal } from '../lib/goal';
import { first, openAt, planContext } from '../lib/workshop';
import { workshopQuestion } from '../lib/workshop-schema';
import { createBackup, parseBackup } from '../lib/backup';
import { buildQuickPlan } from '../lib/quick-plan';

const vision = { kind: 'practice', title: 'Feel at home swimming laps', prerequisite: 'none' } as const;
function swimmer(): DiscoveryRequest {
  return {
    workshop: true,
    guided: true,
    ambitionFirst: true,
    requestId: crypto.randomUUID(),
    minutesPerWeek: 90,
    vision,
    focus: {
      kind: 'activity',
      subject: 'swimming laps',
      reason: 'quiet time',
      role: null,
      application: null,
    },
    answers: [
      { question: first.question, answer: 'I like swimming laps for quiet time', source: 'written' },
      { question: 'What should the year look like?', dimension: 'vision', answer: vision.title },
      { question: 'When did you last swim?', dimension: 'experience', answer: 'Last month' },
      {
        question: 'What should we protect?',
        dimension: 'commitment',
        answer: 'I work rotating shifts',
        source: 'written',
      },
    ],
    facts: [{ factor: 'context', quote: 'rotating shifts', turn: 4 }],
  };
}

const question = {
  dimension: 'setting',
  question: 'Where could you get to a pool?',
  options: ['One bus away', 'Close to home', 'A short walk from work'],
  style: 'choice',
  prop: 'shoe',
  decision: 'Pool access',
  reaction: 'Let’s factor in travel.',
  resource: null,
  hatIdea: null,
  unresolved: null,
  art: [],
  learned: [],
  irrelevant: ['context'],
} as const;

describe('a plan that fits a real week', () => {
  it.each([
    [30, 30, 30],
    [30, 30, 45],
    [45, 50, 55],
  ])(
    'keeps a distinct feasible choice for proposed %i-minute swims, including duplicates and over-budget options',
    (a, b, c) => {
      const req = swimmer();
      const response = offerGoal(req, {
        question: 'Which pace?',
        reaction: 'Pick your pace!',
        targets: [a, b, c].map((minutes) => ({
          kind: 'weeks',
          activity: 'Swim laps',
          minutes,
          sessions: 3,
          count: 40,
        })),
      });
      if (response.ready) throw Error('missing target choice');
      const { options, targets } = response.question;
      expect(new Set(options).size).toBe(options.length);
      expect(options.length).toBeGreaterThanOrEqual(2);
      expect(
        targets?.every((g) => validGoal(g, 90) && g.kind === 'weeks' && g.activity === 'Swim laps'),
      ).toBe(true);
    },
  );
  it('keeps measurable alternatives when another uses a generic unit and never accepts a wholly generic set', () => {
    const req = swimmer();
    req.vision = { ...vision, kind: 'milestone' };
    const generic = { kind: 'total' as const, unit: 'sessions', minutesPerUnit: 45, count: 30 };
    const offer = {
      question: 'What fits?',
      reaction: 'Here we go!',
      targets: [generic, { ...generic, unit: 'laps' }, { ...generic, unit: 'laps', count: 40 }],
    };
    const response = offerGoal(req, offer);
    if (response.ready) throw Error('missing target choice');
    expect(response.question.options).toEqual(['30 laps in 12 months', '40 laps in 12 months']);
    expect(() => offerGoal(req, { ...offer, targets: [generic, generic, generic] })).toThrow(
      'Invalid target choices',
    );
  });

  it('does not mistake a wish for a baseline or ask for another outcome when the opener gives both', () => {
    const req = swimmer();
    req.answers = [
      { question: first.question, answer: 'I want to swim laps to unwind after work.', source: 'written' },
    ];
    req.vision = undefined;
    req.focus = undefined;
    req.facts = undefined;
    const learned = [{ factor: 'experience' as const, quote: 'swim laps', turn: 1 }];
    expect(citationsFor(req, learned)).toEqual([]);
    const focus = {
      kind: 'activity' as const,
      reason: 'unwind after work',
      subject: null,
      role: null,
      application: null,
    };
    const year = {
      dimension: 'vision' as const,
      question: 'Which year would you love?',
      reaction: 'Picture your year!',
      visions: [
        vision,
        { ...vision, title: 'Swim with a club' },
        { ...vision, title: 'Get comfortable in different pools' },
      ],
    };
    expect(exploreNext(req, { learned, focus, next: year })).toMatchObject({
      question: { dimension: 'vision', focus: { subject: 'swim laps' }, facts: [] },
    });
    expect(() =>
      exploreNext(req, {
        learned,
        focus,
        next: {
          dimension: 'outcome',
          question: 'Which result by year end?',
          reaction: 'Think ahead!',
          options: ['Swim regularly', 'Swim with friends', 'Learn new strokes'],
          style: 'choice',
          prop: 'shoe',
          art: [],
          hatIdea: null,
          decision: 'year',
        },
      }),
    ).toThrow('Offer a vision');
  });

  it('keeps the selected yearly count and cue if the model dropped the number of weeks', () => {
    const goal = { kind: 'weeks' as const, activity: 'Swim laps', sessions: 2, minutes: 30, count: 40 };
    const fixed = weeklyPromise('I will swim after work.', goal, 'After breakfast on my days off.');
    expect(fixed).toBe(
      'I’ll swim laps for 30 minutes after breakfast on my days off, 2 days a week for 40 weeks in the next year.',
    );
    const complete = 'I’ll swim for 30 minutes, 2 days a week for 40 weeks so I feel recharged.';
    expect(weeklyPromise(complete, goal)).toBe(complete);
  });

  it('distinguishes a busy schedule from actual access and uses the answers before setting a target', () => {
    const req = swimmer();
    const candidate = {
      ...question,
      options: [...question.options],
      art: [],
      learned: [],
      irrelevant: ['context' as const],
    };
    expect(agenda(req)).toEqual(['setting', 'budget', 'personal_value']);
    expect(missing(req, candidate, agenda(req))).toContain('setting');
    const budget = decideNext(req, {
      ...candidate,
      dimension: 'budget',
      question: 'What fits?',
      options: ['A pass', 'A class', 'A membership'],
    });
    expect(budget).toMatchObject({
      question: { options: expect.arrayContaining(['Skip this · plan for no new spending']) },
    });
    expect(decideNext(req, candidate)).toMatchObject({ question: { dimension: 'setting' } });
    req.answers.push(
      { dimension: 'setting', question: question.question, answer: question.options[0] },
      {
        dimension: 'personal_value',
        question: 'What would that quiet time give you?',
        answer: 'An hour just for me',
      },
    );
    expect(needsGoal(req)).toBe(false);
    req.answers.push({
      dimension: 'budget',
      question: 'What fits?',
      answer: '€25 per month',
      source: 'written',
    });
    expect(workshopQuestion.safeParse(req).success).toBe(true);
    expect(needsGoal(req)).toBe(true);
    const context = planContext(req.answers, req.focus);
    expect(context).toEqual({
      commitment: 'I work rotating shifts',
      setting: 'One bus away',
      motivation: 'An hour just for me',
      budget: '€25 per month',
    });
    expect(planContext(req.answers.slice(0, 4), req.focus)).toEqual({
      commitment: context.commitment,
      motivation: 'quiet time',
    });
  });

  it('follows the actual obstacle with a recovery and coaching preference, even after answer ten', () => {
    const req = swimmer();
    const goal: Goal = { kind: 'weeks', count: 40, activity: 'Swim laps', minutes: 20, sessions: 2 };
    req.goal = goal;
    req.answers.push(
      { dimension: 'personal_value', question: 'Why now?', answer: 'Time for me' },
      { dimension: 'setting', question: 'Where?', answer: 'By bus' },
      { dimension: 'budget', question: 'Spend?', answer: 'Free' },
      { dimension: 'horizon', question: 'Pace?', answer: goalLabel(goal) },
    );
    expect(agenda(req)).toEqual(['cue', 'friction']);
    expect(openAt([...req.answers, { dimension: 'cue' }], req.answers.length)).toBe(true);
    req.answers.push(
      { dimension: 'cue', question: 'When?', answer: 'Before the late shift', source: 'written' },
      { dimension: 'friction', question: 'What happened last time?', answer: 'Missed the bus' },
    );
    expect(agenda(req)).toEqual(['recovery', 'support']);
    req.answers.push({
      dimension: 'recovery',
      question: 'How would you restart?',
      answer: 'Take the next bus',
    });
    expect(agenda(req)).toEqual(['support']);
    req.answers.push({
      dimension: 'support',
      question: 'How should your agent respond?',
      answer: 'Only when I ask',
    });
    expect(workshopQuestion.safeParse(req).success).toBe(true);
    expect(agenda(req)).toEqual([]);
  });

  it('round-trips selected notes but rejects unrelated personal fields in restored backups', () => {
    const saved = buildQuickPlan({
      activity: 'Take a walk',
      minutes: 10,
      days: 2,
      cue: 'After work',
      obstacle: 'I forget',
      startDate: '2027-01-01',
    });
    saved.plan.context = { budget: 'Free only', support: 'Check in gently' };
    const file = createBackup(saved);
    expect(parseBackup(file).plan.context).toEqual(saved.plan.context);
    const data = JSON.parse(file);
    data.plan.context.area = 'Neighborhood';
    expect(() => parseBackup(JSON.stringify(data))).toThrow();
  });
});
